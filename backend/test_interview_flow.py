"""Run with python -m unittest test_interview_flow from the backend directory."""

from io import BytesIO
import json
import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

from docx import Document
from flask_jwt_extended import create_access_token
from PyPDF2 import PdfWriter
from PyPDF2.generic import DecodedStreamObject, DictionaryObject, NameObject

with patch.dict(os.environ, {
    'DATABASE_URL': 'sqlite://',
    'OPENAI_API_KEY': 'offline-test-placeholder',
    'JWT_SECRET': 'offline-test-signing-secret',
    'CORS_ORIGINS': 'https://interview-nav.vercel.app',
}):
    from app import app, client, db, generate_personalized_feedback
    from model import InterviewSession, PerformanceReport


QUESTIONS = [f'How would you approach scenario {number}?' for number in range(1, 7)]
ROLE = {'company_name': 'Example', 'job_role': 'Engineer', 'interview_level': 'Intermediate'}


def completion(content):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])


def evaluation(count, score=.75, *, complete=True):
    return completion(json.dumps({
        "overall_feedback": (
            "### Communication Skills\nName the main point early.\n"
            "### Confidence\nExplain decisions in your own words.\n"
            "### Areas for Improvement\nAdd a measurable result.\n"
            "### General Advice for Success\nRehearse your strongest example aloud."
        ) if complete else "### Communication Skills\nName the main point early.",
        "questions_analysis": [
            {"question_number": index, "status": "Partial", "score": score, "feedback": "Explain the result."}
            for index in range(1, count + 1)
        ],
    }))


def docx_file(lines):
    document = Document()
    for line in lines:
        document.add_paragraph(line)
    file = BytesIO()
    document.save(file)
    file.seek(0)
    return file


def pdf_file(lines):
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    page = writer.pages[0]
    page[NameObject('/Resources')] = DictionaryObject({
        NameObject('/Font'): DictionaryObject({
            NameObject('/F1'): DictionaryObject({
                NameObject('/Type'): NameObject('/Font'),
                NameObject('/Subtype'): NameObject('/Type1'),
                NameObject('/BaseFont'): NameObject('/Helvetica'),
            }),
        }),
    })
    content = DecodedStreamObject()
    rows = ' T* '.join(f'({line}) Tj' for line in lines)
    content.set_data(f'BT /F1 12 Tf 14 TL 50 780 Td {rows} ET'.encode('ascii'))
    page[NameObject('/Contents')] = writer._add_object(content)
    file = BytesIO()
    writer.write(file)
    file.seek(0)
    return file


TECH_RESUME = [
    'Sam Example', 'sam@example.invalid', 'Experience',
    'Developed an internal support dashboard and implemented automated application testing.',
    'Skills', 'Python, PostgreSQL, and accessibility testing.',
]


class InterviewFlowTest(unittest.TestCase):
    def test_postgresql_url_selects_installed_driver(self):
        from config import database_url

        connection = 'candidate:fixture@localhost/interview?sslmode=require'
        for scheme in ('postgresql', 'postgres'):
            with self.subTest(scheme=scheme):
                self.assertEqual(
                    database_url(f'{scheme}://{connection}'),
                    f'postgresql+psycopg2://{connection}',
                )
        self.assertEqual(database_url('sqlite://'), 'sqlite://')
        explicit = f'postgresql+psycopg://{connection}'
        self.assertEqual(database_url(explicit), explicit)

    def test_placeholder_answers_cannot_receive_credit(self):
        with patch.object(client.chat.completions, 'create') as provider:
            report = generate_personalized_feedback([f'test {i + 1}' for i in range(6)], QUESTIONS)
            self.assertEqual([entry['score'] for entry in report['questions_analysis']], [0] * 6)
            self.assertIn('### General Advice for Success', report['overall_feedback'])
            provider.assert_not_called()

        with patch.object(client.chat.completions, 'create', return_value=evaluation(2, .8)):
            mixed = generate_personalized_feedback(['DNS', 'test 2'], QUESTIONS[:2])
            self.assertEqual([entry['score'] for entry in mixed['questions_analysis']], [.8, 0])

    def test_audio_only_synthesizes_current_or_next_saved_standard_question(self):
        long_question = ('What specific techniques did you use to implement access controls '
                         'in a project, and how did you verify the results after the launch?')
        questions = [QUESTIONS[0], long_question, *QUESTIONS[2:]]
        with patch.object(client.chat.completions, 'create', return_value=completion('\n'.join(questions))) as provider:
            created = self.upload()
        self.assertEqual(created.status_code, 200)
        self.assertEqual(provider.call_count, 1)
        url = '/api/interview/' + created.json['session_id'] + '/audio'
        args = {'question_index': 1, 'voice': 'af_heart'}
        with patch('app.question_audio') as audio:
            audio.wav.return_value = b'RIFF'
            self.assertEqual(self.http.post(url, json=args).status_code, 401)
            with app.app_context():
                unrelated = create_access_token(identity='999')
            self.assertEqual(self.http.post(url, json=args, headers={
                'Authorization': 'Bearer ' + unrelated,
            }).status_code, 403)
            self.assertEqual(self.post(url, **{**args, 'question_index': 2}).status_code, 404)
            self.assertEqual(self.post(url, **{**args, 'voice': ['invalid']}).status_code, 400)
            self.assertEqual(self.post(url, **{**args, 'part': 1}).status_code, 204)
            audio.wav.assert_not_called()
            response = self.post(url, **args, text='arbitrary text')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.content_type, 'audio/wav')
            audio.wav.assert_called_once_with(long_question, 'af_heart')

    def setUp(self):
        self.http = app.test_client()
        with app.app_context():
            db.create_all()
        result = self.http.post('/api/register', json={
            'username': 'candidate', 'email': 'candidate@example.invalid', 'password': 'offline-password',
        })
        self.assertEqual(result.status_code, 201)
        self.headers = {'Authorization': 'Bearer ' + result.json['access_token']}

    def tearDown(self):
        with app.app_context():
            db.drop_all()

    def upload(self, mode='standard', request_id=None, file=None, role=None):
        data = {**ROLE, 'mode': mode, 'cv_file': file or (docx_file(TECH_RESUME), 'sample.docx')}
        if role is not None:
            data['job_role'] = role
        if request_id is not None:
            data['request_id'] = request_id
        return self.http.post('/api/upload-cv', data=data, headers=self.headers)

    def post(self, path, **fields):
        return self.http.post(path, json=fields, headers=self.headers)

    def test_authentication_and_browser_origin(self):
        origin = 'https://interview-nav.vercel.app'
        for path in ('/api/register', '/api/login'):
            preflight = self.http.options(path, headers={
                'Origin': origin, 'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'content-type',
            })
            self.assertEqual(preflight.headers.get('Access-Control-Allow-Origin'), origin)
        denied_origin = self.http.options('/api/login', headers={
            'Origin': 'https://unapproved.example', 'Access-Control-Request-Method': 'POST',
        })
        self.assertNotIn('Access-Control-Allow-Origin', denied_origin.headers)
        denied_login = self.http.post('/api/login', json={'username': 'candidate', 'password': 'wrong'})
        self.assertEqual(denied_login.status_code, 401)
        with app.app_context():
            legacy = create_access_token(identity='1', expires_delta=False)
        denied_token = self.http.get('/api/profile', headers={'Authorization': 'Bearer ' + legacy})
        self.assertEqual(denied_token.json['code'], 'AUTH_REQUIRED')

    def test_standard_flow_retry_history_and_deduplication(self):
        initial_questions = completion('\n'.join(f'{index}. {q}' for index, q in enumerate(QUESTIONS, 1)))
        with patch.object(client.chat.completions, 'create', side_effect=[
            initial_questions, evaluation(6, complete=False), evaluation(6), evaluation(1, .95),
        ]) as provider:
            request_id = str(uuid4())
            created = self.upload(request_id=request_id)
            self.assertEqual(created.status_code, 200)
            session_id = created.json['session_id']
            self.assertEqual(created.json['current'], self.http.get('/api/interview/question',
                headers=self.headers, query_string={'session_id': session_id}).json)
            self.assertEqual(self.upload(request_id=request_id).json['session_id'], session_id)
            for index, question in enumerate(QUESTIONS):
                current = self.http.get('/api/interview/question', headers=self.headers,
                                        query_string={'session_id': session_id}).json
                self.assertEqual(current['question'], question)
                fields = {'session_id': session_id, 'answer': 'My answer ' + str(index), 'question_index': index}
                accepted = self.post('/api/interview/answer', **fields)
                self.assertEqual(accepted.status_code, 200)
                self.assertEqual(self.post('/api/interview/answer', **fields).json, accepted.json)
                stale = self.post('/api/interview/answer', **{**fields, 'answer': 'Different answer'})
                self.assertEqual(stale.status_code, 409)
            active = self.http.get('/api/interview/active', headers=self.headers).json['interviews']
            self.assertTrue(active[0]['completed'])
            failed = self.post('/api/report/generate', session_id=session_id)
            self.assertEqual(failed.status_code, 503)
            result = self.post('/api/report/generate', session_id=session_id).json
            self.assertEqual(result['report']['accuracy_level'], '75.00%')
            self.assertEqual(result['report']['answers_received'], 6)
            self.assertEqual(self.post('/api/report/generate', session_id=session_id).json['report_id'],
                             result['report_id'])
            retry_url = '/api/report/' + session_id + '/retry'
            revised = {'question_index': 0, 'answer': 'I measured the result before and after.'}
            retry = self.post(retry_url, **revised).json
            self.assertEqual(retry['retry']['score'], .95)
            self.assertEqual(retry['earned_xp'], 25)
            replayed = self.post(retry_url, **revised).json
            self.assertEqual(replayed['retry']['score'], .95)
            self.assertEqual(replayed.get('earned_xp', 0), 0)
            saved = self.http.get('/api/report/' + session_id, headers=self.headers).json['report']
            self.assertEqual(saved['accuracy_level'], '75.00%')
            self.assertEqual(saved['retries']['0']['score'], .95)
            self.assertEqual(saved['detailed_responses'][0]['candidate_answer'], 'My answer 0')
            self.assertEqual(provider.call_count, 4)
            with app.app_context():
                self.assertEqual(PerformanceReport.query.count(), 1)
                self.assertEqual(InterviewSession.query.count(), 1)

    def test_mock_adds_follow_up_and_other_users_cannot_open_it(self):
        initial = completion('\n'.join(QUESTIONS))
        extra = completion('What data did you collect about the performance change?')
        with patch.object(client.chat.completions, 'create', side_effect=[initial, extra]) as provider:
            created = self.upload(mode='mock')
            self.assertEqual(created.status_code, 200)
            self.assertNotIn('next_audio_question', created.json['current'])
            session_id = created.json['session_id']
            audio_url = f'/api/interview/{session_id}/audio'
            self.assertEqual(self.post(audio_url, question_index=1, voice='af_heart').status_code, 404)
            result = self.post('/api/interview/answer', session_id=session_id,
                               question_index=0, answer='I improved the performance.')
            self.assertEqual(result.json['question'], extra.choices[0].message.content)
            self.assertTrue(result.json['is_follow_up'])
            self.assertEqual(result.json['role'], ROLE['job_role'])
            self.assertEqual(result.json['total'], 7)
            self.assertEqual(result.json['next_audio_question'], QUESTIONS[1])
            with patch('app.question_audio') as audio:
                audio.wav.return_value = b'RIFF'
                self.assertEqual(self.post(audio_url, question_index=2, voice='af_heart').status_code, 200)
                audio.wav.assert_called_once_with(QUESTIONS[1], 'af_heart')
            next_question = self.post('/api/interview/answer', session_id=session_id,
                                      question_index=1, answer='I collected p95 latency.')
            self.assertEqual(next_question.json['question'], QUESTIONS[1])
            self.assertEqual(provider.call_count, 2)

        other = self.http.post('/api/register', json={
            'username': 'other', 'email': 'other@example.invalid', 'password': 'offline-password',
        })
        denied = self.http.get('/api/interview/question', query_string={'session_id': session_id},
                               headers={'Authorization': 'Bearer ' + other.json['access_token']})
        self.assertEqual(denied.status_code, 403)

    def test_invalid_upload_and_question_set(self):
        with patch.object(client.chat.completions, 'create', return_value=completion('What?')) as provider:
            invalid = self.http.post('/api/upload-cv', headers=self.headers,
                                     data={**ROLE, 'cv_file': (BytesIO(b'not a pdf'), 'broken.pdf')})
            self.assertEqual(invalid.status_code, 400)
            provider.assert_not_called()
            self.assertEqual(self.upload().status_code, 503)
            with app.app_context():
                self.assertEqual(InterviewSession.query.count(), 0)

    def test_rejects_non_resumes_before_saving_or_calling_the_provider(self):
        examples = [
            (BytesIO(b'\x89PNG\r\n\x1a\n'), 'photo.png'),
            (BytesIO(b'\x89PNG\r\n\x1a\n'), 'renamed.pdf'),
            (pdf_file(['Government of India', 'Aadhaar Card', 'Demo Identity', '0000 0000 0000']), 'renamed-resume.pdf'),
            (docx_file(['Chapter One Test', 'Skills', 'Read the chapter and answer the following discussion questions.',
                        'Projects', 'Explain the assumptions for the project described in this exercise.']), 'resume.docx'),
            (pdf_file(['Quarterly transactions', 'January Revenue Expenses Tax', 'Service Sales Refunds 1000 200 70',
                       'February Revenue Expenses Tax', 'Services Sales Billing 1300 190 60']), 'ledger.pdf'),
            (docx_file(['Annual Report', 'Executive Summary', 'Company Profile', 'Contact editor@example.invalid',
                        'Our team developed new programs and delivered better results across the organization.']), 'company.docx'),
            (pdf_file(['Academic Transcript', 'Education', 'Bachelor of Commerce', 'Subject Credits Marks',
                       'Accounting Finance Business Economics Semester Result Term One']), 'transcript.pdf'),
            (pdf_file(['Curriculum Vitae', 'Chapter 1 Test', 'Directions: Select the best answer for every question.',
                       'Explain the principles covered last week and show your work.']), 'resume.pdf'),
            (pdf_file([]), 'blank.pdf'),
        ]
        with patch.object(client.chat.completions, 'create') as provider:
            for file in examples:
                with self.subTest(file=file[1]):
                    response = self.upload(file=file)
                    self.assertEqual(response.status_code, 400)
                    self.assertEqual(response.json['code'], 'RESUME_REQUIRED')
            provider.assert_not_called()
            with app.app_context():
                self.assertEqual(InterviewSession.query.count(), 0)

    def test_checks_resume_on_selection_without_generating_questions(self):
        with patch.object(client.chat.completions, 'create') as provider:
            rejected = self.post('/api/resume/validate')
            self.assertEqual(rejected.json['code'], 'RESUME_REQUIRED')
            rejected = self.http.post('/api/resume/validate', headers=self.headers, data={
                'cv_file': (BytesIO(b'not a PDF'), 'resume.pdf'),
            })
            self.assertEqual(rejected.status_code, 400)
            accepted = self.http.post('/api/resume/validate', headers=self.headers, data={
                'cv_file': (docx_file(TECH_RESUME), 'candidate.docx'),
            })
            self.assertEqual(accepted.json, {'valid': True})
            provider.assert_not_called()
            with app.app_context():
                self.assertEqual(InterviewSession.query.count(), 0)

    def test_accepts_resumes_across_professions(self):
        samples = [
            ('Finance Associate', ['Test Candidate', 'Education', 'B.Com in Commerce',
                                   'Skills', 'Excel, bookkeeping, tax preparation and budget analysis.',
                                   'Projects', 'Prepared a budget for a campus event.']),
            ('HR Coordinator', ['Test Candidate', 'Professional Experience',
                                'Coordinated employee onboarding and managed interview scheduling.',
                                'Skills', 'Employee relations, recruiting, payroll and data entry.']),
            ('Nurse', ['Test Candidate', 'Clinical Experience',
                       'Assisted with triage and documented patient observations during the supervised placement.',
                       'Education', 'Bachelor of Science in Nursing.']),
            ('Lab Assistant', ['Test Candidate', 'Education', 'B.Sc in Chemistry',
                               'Projects', 'Compared water samples under controlled conditions.',
                               'Skills', 'Laboratory safety, titration, sample preparation and accurate reporting.']),
            ('Electrician', ['Test Candidate', 'Apprentice Electrician, 2020 to 2023',
                             'Installed wiring and repaired lighting fixtures in residential buildings.',
                             'Maintained service logs and documented panel readings on site.']),
            ('Design Intern', ['Test Candidate', 'test@example.invalid',
                               'I am a design student pursuing a Bachelor of Fine Arts.',
                               'I built prototypes and edited illustrations for the campus magazine.']),
        ]
        with patch.object(client.chat.completions, 'create', return_value=completion('\n'.join(QUESTIONS))) as provider:
            for role, lines in samples:
                with self.subTest(role=role):
                    response = self.upload(file=(pdf_file(lines), 'candidate.pdf'), role=role)
                    self.assertEqual(response.status_code, 200, response.json)
            document = Document()
            cells = document.add_table(rows=len(TECH_RESUME), cols=1).columns[0].cells
            for cell, line in zip(cells, TECH_RESUME):
                cell.text = line
            table_file = BytesIO()
            document.save(table_file)
            table_file.seek(0)
            response = self.upload(file=(table_file, 'table-resume.docx'))
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(provider.call_count, len(samples) + 1)


if __name__ == '__main__':
    unittest.main()
