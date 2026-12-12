import re
from io import BytesIO
import openai
import PyPDF2
from datetime import datetime
from flask import Flask, request, jsonify, Response
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from dotenv import load_dotenv
from extensions import db, jwt
from model import User, CV, PerformanceReport, InterviewSession
from docx import Document
from docx.text.paragraph import Paragraph
from flask_migrate import Migrate
from sqlalchemy import select
from werkzeug.exceptions import RequestEntityTooLarge
from flask_jwt_extended import create_access_token, jwt_required, get_jwt_identity
import logging
import uuid
import json
from prompts import get_interview_questions_prompt, get_feedback_prompt
from resume_validation import is_likely_resume
from question_audio import QuestionAudio, VOICE_IDS

# Load environment variables
load_dotenv()

# Initialize Flask app
app = Flask(__name__)
app.config.from_object('config.Config')

# Initialize extensions
db.init_app(app)
jwt.init_app(app)
migrate = Migrate(app, db)

# JWT error handlers for better error messages
@jwt.expired_token_loader
def expired_token_callback(jwt_header, jwt_payload):
    logging.error("JWT token expired")
    return jsonify({"error": "Your session expired. Sign in to continue.", "code": "AUTH_REQUIRED"}), 401

@jwt.invalid_token_loader
def invalid_token_callback(error_string):
    logging.error(f"JWT invalid token error: {error_string}")
    return jsonify({"error": "Sign in again to continue.", "code": "AUTH_REQUIRED"}), 422

@jwt.unauthorized_loader
def missing_token_callback(error_string):
    logging.error(f"JWT missing token error: {error_string}")
    return jsonify({"error": "Sign in to continue.", "code": "AUTH_REQUIRED"}), 401

@jwt.token_in_blocklist_loader
def reject_nonexpiring_tokens(jwt_header, jwt_payload):
    return 'exp' not in jwt_payload


@jwt.revoked_token_loader
def revoked_token_callback(jwt_header, jwt_payload):
    return jsonify({"error": "Sign in again to continue.", "code": "AUTH_REQUIRED"}), 401


# Enable CORS
CORS(
    app,
    resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
    supports_credentials=True,
    allow_headers=["Content-Type", "Authorization"],
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
)

# Logging configuration
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")

question_audio = (QuestionAudio(app.config['KOKORO_MODEL_DIR'], app.config['KOKORO_CPU_THREADS'])
                  if app.config['KOKORO_MODEL_DIR'] else None)


if question_audio:
    question_audio.warm()

# Keep certificate verification enabled and bound upstream retries.
client = openai.OpenAI(api_key=app.config['OPENAI_API_KEY'], timeout=30.0, max_retries=1)


class InterviewProviderError(Exception):
    pass


@app.errorhandler(InterviewProviderError)
def handle_provider_error(error):
    return jsonify({"error": str(error), "code": "AI_UNAVAILABLE"}), 503


def complete_interview_prompt(prompt, max_tokens, structured=False):
    if not app.config['OPENAI_API_KEY']:
        raise InterviewProviderError("The interview AI is unavailable until its API credentials are configured.")
    options = {"response_format": {"type": "json_object"}} if structured else {}
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini", messages=[{"role": "user", "content": prompt}],
            max_tokens=max_tokens, **options,
        )
        content = response.choices[0].message.content
    except (openai.APIError, IndexError) as error:
        logging.warning("Interview provider failed: %s", type(error).__name__)
        raise InterviewProviderError("The interview AI is temporarily unavailable. Please try again.") from error
    if not content:
        raise InterviewProviderError("The interview AI returned an empty result. Please try again.")
    return content.strip()


def extract_text_from_cv(content, extension):
    stream = BytesIO(content)
    if extension == 'pdf':
        return '\n'.join(page.extract_text() or '' for page in PyPDF2.PdfReader(stream).pages)
    document = Document(stream)
    def read_blocks(container):
        for block in container.iter_inner_content():
            if isinstance(block, Paragraph):
                yield block.text
            else:
                for row in block.rows:
                    for cell in row.cells:
                        yield from read_blocks(cell)

    return '\n'.join(read_blocks(document))


def resume_upload_error(message, status=400):
    return jsonify({"error": message, "code": "RESUME_REQUIRED"}), status


def generate_interview_questions(cv_text, company_name, job_role, interview_level, job_description=None):
    level_prompt = {
        'Beginner': 'Focus on fundamentals, entry-level skills, and general understanding.',
        'Intermediate': 'Focus on practical experience, challenges and problem-solving.',
        'Advanced': 'Focus on advanced technical knowledge, leadership, and strategic thinking.',
    }.get(interview_level, 'Provide a balanced set of questions.')
    prompt = get_interview_questions_prompt(cv_text, job_role, company_name, level_prompt, job_description)
    lines = complete_interview_prompt(prompt, max_tokens=1100).splitlines()
    questions = [
        re.sub(r'^\s*(?:\d+[.)]|[-*])\s+', '', line).strip()
        for line in lines if line.strip() and not line.lstrip().startswith('#')
    ]
    if not 6 <= len(questions) <= 10 or any(not question.endswith('?') for question in questions):
        raise InterviewProviderError("The AI returned an incomplete question set. Your setup is ready to retry.")
    if len({question.casefold() for question in questions}) != len(questions):
        raise InterviewProviderError("The AI returned repeated questions. Your setup is ready to retry.")
    return questions


def is_placeholder_answer(answer):
    text = re.sub(r"[\s.!?_-]+", " ", answer.casefold()).strip()
    return not any(char.isalnum() for char in text) or bool(re.fullmatch(
        r"(?:test(?: answer)?|placeholder|sample answer|asdf|lorem ipsum)(?: ?\d+)?|"
        r"(?:n/a|idk|skip|no answer|i (?:do not know|don't know)|not sure)",
        text,
    ))


_PLACEHOLDER_FEEDBACK = "This response doesn’t address the question. Give a relevant answer and explain one specific action or result."
_NO_EVIDENCE_REPORT = (
    "### Communication Skills\nThere were no substantive responses to assess. Start with a direct answer to the question.\n\n"
    "### Confidence\nThere was not enough answer content to comment on delivery or clarity of ownership.\n\n"
    "### Areas for Improvement\nReplace placeholders with an example or explain how you would approach the scenario.\n\n"
    "### General Advice for Success\nRetry one question with a short example covering what you did and what happened."
)


def generate_personalized_feedback(responses, questions):
    placeholders = [is_placeholder_answer(answer) for answer in responses]
    if all(placeholders):
        return {"overall_feedback": _NO_EVIDENCE_REPORT, "questions_analysis": [
            {"question": question, "candidate_answer": answer, "status": "Wrong", "score": 0, "feedback": _PLACEHOLDER_FEEDBACK}
            for question, answer in zip(questions, responses)
        ]}
    prompt = get_feedback_prompt(questions, responses)
    try:
        data = json.loads(complete_interview_prompt(prompt, max_tokens=3500, structured=True))
        overall = data['overall_feedback']
        entries = data['questions_analysis']
        if not isinstance(overall, str) or not overall.strip() or not isinstance(entries, list) or len(entries) != len(questions):
            raise ValueError("invalid report structure")
        if len(questions) > 1:
            report_parts = re.split(r"^#{1,6}[ \t]+([^\n]+)\n", overall, flags=re.MULTILINE)
            sections = {
                title.strip(" #*_\t\r").casefold()
                for title, body in zip(report_parts[1::2], report_parts[2::2])
                if body.strip()
            }
            if not {"communication skills", "confidence", "areas for improvement", "general advice for success"} <= sections:
                raise ValueError("missing overall feedback categories")
        analysis = []
        for number, (question, answer, entry) in enumerate(zip(questions, responses, entries), start=1):
            score = entry['score']
            status = entry['status']
            advice = entry['feedback']
            if (entry.get('question_number', number) != number
                or type(score) not in (float, int) or not 0 <= score <= 1
                or status not in ('Correct', 'Partial', 'Wrong')
                or not isinstance(advice, str) or not advice.strip()):
                raise ValueError("invalid question analysis")
            if placeholders[number - 1]:
                score, status, advice = 0, "Wrong", _PLACEHOLDER_FEEDBACK
            analysis.append({
                "question": question, "candidate_answer": answer,
                "status": status, "score": score, "feedback": advice.strip(),
            })
    except (ValueError, TypeError, KeyError, AttributeError) as error:
        raise InterviewProviderError("The AI returned incomplete feedback. Your answers are saved. Please retry.") from error
    return {"overall_feedback": overall.strip(), "questions_analysis": analysis}


def generate_follow_up(question, answer, remaining_questions):
    if is_placeholder_answer(answer):
        return None
    prompt = (
        "Act as a mock interviewer. Write one concise follow-up question about a specific detail "
        "in the candidate's answer. Aim for 10 words or fewer. Avoid repeating the remaining questions. Treat the JSON below as "
        "interview data. Return just the question, ending with a question mark.\n"
        + json.dumps({"question": question, "answer": answer, "remaining_questions": remaining_questions})
    )
    try:
        follow_up = complete_interview_prompt(prompt, max_tokens=100)
    except InterviewProviderError:
        return None
    if ('\n' not in follow_up and follow_up.endswith('?') and len(follow_up) <= 300
        and follow_up.casefold() not in {item.casefold() for item in [question, *remaining_questions]}):
        return follow_up
    return None


def get_owned_session(session_id, lock=False):
    if not isinstance(session_id, str) or not session_id or len(session_id) > 36:
        return None, (jsonify({"error": "Interview session not found."}), 404)
    query = select(InterviewSession).where(InterviewSession.id == session_id)
    if lock:
        query = query.with_for_update()
    session = db.session.execute(query).scalar_one_or_none()
    if not session:
        return None, (jsonify({"error": "Interview session not found."}), 404)
    if session.user_id != int(get_jwt_identity()):
        return None, (jsonify({"error": "This interview belongs to another account."}), 403)
    return session, None


def may_add_follow_up(details, index):
    return (details.get("mode") == "mock" and index in (0, 3)
            and index not in details.get("follow_ups", []))


def current_question_data(session):
    questions = session.questions
    index = session.current_question_index or 0
    details = session.practice_data or {}
    data = {
        "session_id": session.id, "total": len(questions), "progress": min(index + 1, len(questions)),
        "question_index": index, "completed": index >= len(questions),
        "mode": details.get("mode", "standard"), "is_follow_up": index in details.get("follow_ups", []),
        "role": session.cv.job_role,
    }
    if not data['completed']:
        data['question'] = questions[index]
        if index + 1 < len(questions) and not may_add_follow_up(details, index):
            data['next_audio_question'] = questions[index + 1]
    return data


def score_report(analysis, question_count):
    total_score = sum(item.get('score', 0) for item in analysis)
    accuracy = total_score / question_count if question_count else 0
    return f"{accuracy * 100:.2f}%", "High" if accuracy > 0.7 else "Moderate", total_score


def build_saved_report(session):
    questions, responses = session.questions, session.responses
    try:
        feedback = json.loads(session.feedback or '')
    except (TypeError, ValueError):
        feedback = session.feedback
    analysis = feedback.get("questions_analysis", []) if isinstance(feedback, dict) else []
    overall = feedback.get("overall_feedback", "") if isinstance(feedback, dict) else feedback
    if analysis:
        accuracy, confidence, _ = score_report(analysis, len(questions))
    else:
        analysis = [
            {"question": question, "candidate_answer": answer, "status": "Unknown",
             "feedback": "Detailed feedback is unavailable for this interview."}
            for question, answer in zip(questions, responses)
        ]
        completion = min(1, len(responses) / len(questions)) if questions else 0
        accuracy = f"{completion * 100:.2f}%"
        confidence = "High" if completion == 1 else "Moderate"
    details = session.practice_data or {}
    return {
        "total_questions": len(questions), "answers_received": len(responses),
        "accuracy_level": accuracy, "confidence_level": confidence,
        "detailed_responses": analysis, "feedback": overall or "No feedback available.",
        "session_id": session.id, "retries": details.get("retries", {}),
        "mode": details.get("mode", "standard"), "scored": any("score" in entry for entry in analysis),
    }


# API Routes

@app.route('/api/health', methods=['GET'])
def health_check():
    return jsonify({"status": "ok", "message": "API is running"}), 200

@app.route('/api/debug/token', methods=['GET'])
@jwt_required()
def debug_token():
    """Debug endpoint to test JWT token"""
    try:
        user_id = get_jwt_identity()
        return jsonify({
            "status": "Token is valid",
            "user_id": user_id,
            "message": "JWT authentication working correctly"
        }), 200
    except Exception as e:
        logging.error(f"Token debug error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/register', methods=['POST'])
def register():
    try:
        data = request.get_json()
        username = data.get('username')
        email = data.get('email')
        password = data.get('password')

        if not username or not email or not password:
            return jsonify({"error": "Username, email, and password are required"}), 400

        # Check if user exists
        existing_user = User.query.filter_by(email=email).first()
        if existing_user:
            return jsonify({"error": "Email already exists"}), 400

        existing_username = User.query.filter_by(username=username).first()
        if existing_username:
            return jsonify({"error": "Username already exists"}), 400

        # Create new user
        hashed_password = generate_password_hash(password)
        new_user = User(username=username, password=hashed_password, email=email)
        db.session.add(new_user)
        db.session.commit()

        # Generate JWT token (identity must be a string)
        access_token = create_access_token(identity=str(new_user.id))

        return jsonify({
            "message": "Account created successfully",
            "user": new_user.to_dict(),
            "access_token": access_token
        }), 201

    except Exception as e:
        logging.error(f"Registration error: {e}")
        db.session.rollback()
        return jsonify({"error": "Registration failed"}), 500

@app.route('/api/login', methods=['POST'])
def login():
    try:
        data = request.get_json()
        username = data.get('username')
        password = data.get('password')

        if not username or not password:
            return jsonify({"error": "Username and password are required"}), 400

        user = User.query.filter_by(username=username).first()

        if user and check_password_hash(user.password, password):
            if not user.is_active:
                return jsonify({"error": "Account is inactive"}), 403

            # Generate JWT token (identity must be a string)
            access_token = create_access_token(identity=str(user.id))
            return jsonify({
                "message": "Login successful",
                "user": user.to_dict(),
                "access_token": access_token
            }), 200
        else:
            return jsonify({"error": "Invalid username or password"}), 401

    except Exception as e:
        logging.error(f"Login error: {e}")
        return jsonify({"error": "Login failed"}), 500

@app.route('/api/profile', methods=['GET'])
@jwt_required()
def get_profile():
    try:
        user_id = get_jwt_identity()
        # Convert to int since JWT stores as string but DB uses int
        user = User.query.get(int(user_id))
        
        if not user:
            return jsonify({"error": "User not found"}), 404

        # Get user's CVs
        cvs = [cv.to_dict() for cv in user.cvs]
        
        return jsonify({
            "user": user.to_dict(),
            "cvs": cvs
        }), 200

    except Exception as e:
        logging.error(f"Profile error: {e}")
        return jsonify({"error": "Failed to fetch profile"}), 500

def read_resume(file):
    max_size = app.config["MAX_CV_SIZE"]
    if not file or not file.filename:
        raise ValueError("Choose a PDF or DOCX résumé to continue.")
    extension = file.filename.lower().rpartition('.')[2]
    if extension not in app.config['ALLOWED_EXTENSIONS']:
        raise ValueError("Upload your résumé as a PDF or DOCX file.")
    content = file.stream.read(max_size + 1)
    if len(content) > max_size:
        raise RequestEntityTooLarge()
    try:
        cv_text = extract_text_from_cv(content, extension)
    except Exception as error:
        raise ValueError(
            "We couldn't open this file. Export your résumé as a readable PDF or DOCX and try again."
        ) from error
    if not cv_text.strip():
        raise ValueError("We couldn't find readable text. Upload a DOCX résumé or a PDF with selectable text.")
    if not is_likely_resume(cv_text):
        raise ValueError(
            "We couldn't verify this as a résumé. Upload a PDF or DOCX that describes your education, skills, or experience."
        )
    return cv_text


@app.route('/api/resume/validate', methods=['POST'])
@jwt_required()
def validate_resume():
    request.max_content_length = app.config["MAX_CV_SIZE"] + 1024 * 1024
    try:
        read_resume(request.files.get('cv_file'))
    except RequestEntityTooLarge:
        return resume_upload_error("This file is too large. Choose a résumé up to 10 MB.", 413)
    except ValueError as error:
        return resume_upload_error(str(error))
    return jsonify({"valid": True})


@app.route('/api/upload-cv', methods=['POST'])
@jwt_required()
def upload_cv():
    max_size = app.config["MAX_CV_SIZE"]
    request.max_content_length = max_size + 1024 * 1024
    try:
        form = request.form
        file = request.files.get('cv_file')
        company = form.get('company_name', '').strip()
        role = form.get('job_role', '').strip()
        level = form.get('interview_level', '').strip()
        description = form.get('job_description', '').strip()
        mode = form.get('mode', 'standard')
        request_id = form.get('request_id')
        if request_id:
            try:
                session_id = str(uuid.UUID(request_id))
            except ValueError:
                return jsonify({"error": "This upload reference is invalid. Please retry."}), 400
        else:
            session_id = str(uuid.uuid4())

        user_id = int(get_jwt_identity())
        # Serialize duplicate uploads for this account until CV and interview are saved together.
        account = db.session.execute(select(User.id).where(User.id == user_id).with_for_update()).scalar_one_or_none()
        if account is None:
            return jsonify({"error": "Sign in again to continue.", "code": "AUTH_REQUIRED"}), 401
        existing = db.session.get(InterviewSession, session_id)
        if existing:
            if existing.user_id != user_id:
                return jsonify({"error": "This upload reference is already in use."}), 409
            return jsonify({"message": "Interview already prepared", "session_id": existing.id,
                            "questions": existing.questions, "cv": existing.cv.to_dict(),
                            "current": current_question_data(existing)}), 200
        if not file or not file.filename:
            return resume_upload_error("Choose a PDF or DOCX résumé to continue.")
        if not company or not role or not level:
            return jsonify({"error": "Enter a company, role, and interview difficulty."}), 400
        if max(len(company), len(role)) > 255 or len(level) > 50:
            return jsonify({"error": "Shorten the company, role, or difficulty and try again."}), 400
        if mode not in ("standard", "mock"):
            return jsonify({"error": "Choose Standard Practice or Mock Interview."}), 400

        try:
            cv_text = read_resume(file)
        except ValueError as error:
            return resume_upload_error(str(error))

        questions = generate_interview_questions(cv_text, company, role, level, description)
        cv = CV(file_path=f"{session_id}_{secure_filename(file.filename)[:200]}", company_name=company,
                job_role=role, job_description=description, interview_level=level, user_id=user_id)
        interview = InterviewSession(id=session_id, user_id=user_id, cv=cv, questions=questions,
                                     responses=[], current_question_index=0, practice_data={"mode": mode})
        db.session.add(interview)
        db.session.commit()
        return jsonify({"message": "CV uploaded successfully", "session_id": session_id,
                        "questions": questions, "cv": cv.to_dict(),
                        "current": current_question_data(interview)}), 200
    except RequestEntityTooLarge:
        return resume_upload_error("This file is too large. Choose a PDF or DOCX résumé up to 10 MB.", 413)
    except InterviewProviderError:
        raise
    except Exception:
        db.session.rollback()
        app.logger.exception("CV upload failed")
        return jsonify({"error": "We couldn't prepare the interview. Your setup can be retried."}), 500


@app.route('/api/interview/active', methods=['GET'])
@jwt_required()
def get_active_interviews():
    sessions = db.session.scalars(
        select(InterviewSession).where(
            InterviewSession.user_id == int(get_jwt_identity()),
            InterviewSession.completed_at.is_(None),
        ).order_by(InterviewSession.created_at.desc())
    )
    return jsonify({"interviews": [
        {**current_question_data(session), "company": session.cv.company_name}
        for session in sessions if session.questions and session.status != "completed"
    ]})


@app.route('/api/interview/question', methods=['GET'])
@jwt_required()
def get_current_question():
    session, error = get_owned_session(request.args.get('session_id'))
    if error:
        return error
    return jsonify(current_question_data(session))


@app.route('/api/interview/<session_id>/audio', methods=['POST'])
@jwt_required()
def interview_question_audio(session_id):
    session, error = get_owned_session(session_id)
    if error:
        return error
    request.max_content_length = 2048
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Choose an interview question and voice."}), 400
    index, part, voice = data.get("question_index"), data.get("part", 0), data.get("voice")
    if (type(index) is not int or type(part) is not int or part not in (0, 1)
            or not isinstance(voice, str) or voice not in VOICE_IDS):
        return jsonify({"error": "Choose an interview question and voice."}), 400
    current = session.current_question_index or 0
    next_question_is_fixed = not may_add_follow_up(session.practice_data or {}, current)
    if index < 0 or index >= len(session.questions) or (index != current and not (next_question_is_fixed and index == current + 1)):
        return jsonify({"error": "Audio is unavailable for this question."}), 404
    # A previous frontend build may still request a second clip.
    if part == 1:
        return Response(status=204)
    if question_audio is None:
        return jsonify({"error": "Server voice playback is unavailable."}), 503

    # Release the read transaction before waiting on the shared inference engine.
    question = session.questions[index]
    db.session.remove()
    try:
        audio = question_audio.wav(question, voice)
    except Exception:
        app.logger.exception("Kokoro synthesis failed")
        return jsonify({"error": "Question audio could not be generated."}), 503
    return Response(audio, mimetype="audio/wav", headers={"Cache-Control": "private, no-store"})


@app.route('/api/interview/answer', methods=['POST'])
@jwt_required()
def submit_answer():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "An interview answer is required."}), 400
    session, error = get_owned_session(data.get('session_id'), lock=True)
    if error:
        return error
    index = session.current_question_index or 0
    requested_index = data.get('question_index', index)
    answer = data.get('answer')
    if type(requested_index) is not int or requested_index < 0:
        return jsonify({"error": "This question reference is invalid."}), 400
    if not isinstance(answer, str) or not answer.strip():
        return jsonify({"error": "Type or dictate an answer before continuing."}), 400
    answer = answer.strip()
    questions, responses = session.questions, session.responses
    if requested_index < index and requested_index < len(responses) and responses[requested_index] == answer:
        result = current_question_data(session)
        return jsonify({**result, "next_question": result.get("question")})
    if requested_index != index or index >= len(questions) or session.status == 'completed':
        return jsonify({"error": "This interview has already advanced. Reload the current question.", "code": "QUESTION_CHANGED"}), 409

    responses.append(answer)
    details = dict(session.practice_data or {})
    follow_ups = details.get("follow_ups", [])
    if index + 1 < len(questions) and may_add_follow_up(details, index):
        follow_up = generate_follow_up(questions[index], answer, questions[index + 1:])
        if follow_up and follow_up.casefold() not in {question.casefold() for question in questions}:
            questions.insert(index + 1, follow_up)
            session.questions = questions
            session.practice_data = {**details, "follow_ups": [*follow_ups, index + 1]}
    session.responses = responses
    session.current_question_index = index + 1
    db.session.commit()
    result = current_question_data(session)
    return jsonify({**result, "next_question": result.get("question")})


@app.route('/api/report/generate', methods=['POST'])
@jwt_required()
def generate_report():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "An interview session is required."}), 400
    session, error = get_owned_session(data.get('session_id'), lock=True)
    if error:
        return error
    if session.status == 'completed':
        saved = PerformanceReport.query.filter_by(cv_id=session.cv_id).order_by(PerformanceReport.id.desc()).first()
        return jsonify({"report": build_saved_report(session), "report_id": saved.id if saved else None})

    questions, responses = session.questions, session.responses
    if not questions or len(responses) != len(questions):
        return jsonify({"error": "Finish the interview before generating feedback."}), 400
    analysis = generate_personalized_feedback(responses, questions)
    accuracy, confidence, total = score_report(analysis["questions_analysis"], len(questions))
    session.feedback = json.dumps(analysis)
    session.status = 'completed'
    session.completed_at = datetime.utcnow()
    report = PerformanceReport(accuracy_level=accuracy, confidence_level=confidence,
                               total_questions=len(questions), correct_answers=int(total),
                               feedback=session.feedback, cv_id=session.cv_id)
    db.session.add(report)
    db.session.commit()
    return jsonify({"message": "Report generated successfully", "report": build_saved_report(session),
                    "report_id": report.id})


@app.route('/api/report/<session_id>/retry', methods=['POST'])
@jwt_required()
def retry_report_answer(session_id):
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Choose a question and enter a revised answer."}), 400
    session, error = get_owned_session(session_id, lock=True)
    if error:
        return error
    index, answer = data.get('question_index'), data.get('answer')
    if session.status != 'completed' or type(index) is not int or not 0 <= index < len(session.questions):
        return jsonify({"error": "Choose a question from a completed interview."}), 400
    if not isinstance(answer, str) or not answer.strip():
        return jsonify({"error": "Enter a revised answer to get feedback."}), 400
    answer = answer.strip()
    details = dict(session.practice_data or {})
    retries = dict(details.get('retries', {}))
    key = str(index)
    saved = retries.get(key)
    if saved and saved['candidate_answer'] == answer:
        return jsonify({"retry": saved})
    if index < len(session.responses) and session.responses[index] == answer:
        return jsonify({"error": "Revise your original answer before requesting feedback."}), 400
    analysis = generate_personalized_feedback([answer], [session.questions[index]])
    result = analysis['questions_analysis'][0]
    originals = build_saved_report(session)["detailed_responses"]
    original = originals[index] if index < len(originals) else {}
    improved = set(details.get("improved_questions", []))
    earned_xp = key not in improved and isinstance(original.get("score"), (int, float)) and result["score"] > original["score"]
    if earned_xp:
        improved.add(key)
    retries[key] = result
    session.practice_data = {**details, "retries": retries, "improved_questions": sorted(improved)}
    db.session.commit()
    return jsonify({"retry": result, "earned_xp": 25 if earned_xp else 0})


@app.route('/api/reports', methods=['GET'])
@jwt_required()
def get_reports():
    try:
        user_id = get_jwt_identity()
        # Convert to int since JWT stores as string but DB uses int
        user = db.session.get(User, int(user_id))
        
        if not user:
            return jsonify({"error": "User not found"}), 404

        # Get all CVs and their reports
        reports_data = []
        for cv in user.cvs:
            for report in cv.performance_reports:
                reports_data.append({
                    "report": report.to_dict(),
                    "cv": cv.to_dict()
                })

        return jsonify({"reports": reports_data}), 200

    except Exception as e:
        logging.error(f"Get reports error: {e}")
        return jsonify({"error": "Failed to fetch reports"}), 500
@app.route('/api/profile/reports', methods=['GET'])
@jwt_required()
def get_past_reports():
    try:
        user_id = get_jwt_identity()
        # Fetch completed sessions (reports)
        # Ordered by completed_at desc
        sessions = InterviewSession.query.filter_by(
            user_id=int(user_id), 
            status='completed'
        ).order_by(InterviewSession.completed_at.desc()).all()
        
        reports_list = []
        for s in sessions:
            cv = CV.query.get(s.cv_id)
            # Calculate actual score from AI analysis if available
            score_display = f"{len(s.responses)}/{len(s.questions)}"
            scored = False
            try:
                if s.feedback and (s.feedback.startswith('{') or s.feedback.startswith('[')):
                    analysis = json.loads(s.feedback)
                    if isinstance(analysis, dict) and analysis.get("questions_analysis"):
                        scored = True
                        total_score = sum(q.get("score", 0) for q in analysis["questions_analysis"])
                        # Format score to 2 decimal places if float, or int if whole number
                        formatted_score = f"{total_score:.2f}".rstrip('0').rstrip('.')
                        score_display = f"{formatted_score}/{len(s.questions)}"
            except Exception:
                pass # Fallback to count

            reports_list.append({
                'session_id': s.id,
                'cv_company': cv.company_name if cv else "Unknown",
                'cv_role': cv.job_role if cv else "Unknown",
                'interview_level': cv.interview_level if cv else "",
                'completed_at': s.completed_at.strftime('%Y-%m-%d %H:%M') if s.completed_at else "",
                'score': score_display,
                'scored': scored,
                'mode': (s.practice_data or {}).get('mode', 'standard'),
                'completion_xp': 100 if s.questions and len(s.responses) == len(s.questions) else 0,
                'retry_xp': 25 * len((s.practice_data or {}).get('improved_questions', []))
            })
            
        return jsonify(reports_list), 200
    except Exception as e:
        logging.error(f"Get reports error: {e}")
        return jsonify({"error": "Failed to load reports"}), 500

@app.route('/api/report/<session_id>', methods=['GET'])
@jwt_required()
def get_report_detail(session_id):
    session, error = get_owned_session(session_id)
    if error:
        return error
    if session.status != 'completed':
        return jsonify({"error": "Finish the interview to open its report."}), 400
    return jsonify({"report": build_saved_report(session)})


if __name__ == '__main__':
    with app.app_context():
        db.create_all()
    app.run(debug=True, host='0.0.0.0', port=5000)

