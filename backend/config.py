import os
from datetime import timedelta
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()


def database_url(url):
    # SQLAlchemy 2.1 defaults to psycopg 3, while this app installs psycopg2.
    scheme, separator, connection = url.partition('://')
    if separator and scheme in ('postgresql', 'postgres'):
        return f'postgresql+psycopg2://{connection}'
    return url


class Config:
    SECRET_KEY = os.getenv('SECRET_KEY', 'your_secret_key')
    JWT_SECRET_KEY = os.getenv('JWT_SECRET', 'your_jwt_secret_key')
    # Note: Remove ?schema=public from DATABASE_URL - it's not a valid PostgreSQL connection parameter
    # PostgreSQL defaults to 'public' schema automatically
    SQLALCHEMY_DATABASE_URI = database_url(
        os.getenv('DATABASE_URL', 'postgresql://postgres:password@localhost:5432/InterviewNavigator')
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        'pool_pre_ping': True,
        'pool_recycle': 300,
    }
    UPLOAD_FOLDER = os.path.join(os.getcwd(), 'uploads')
    ALLOWED_EXTENSIONS = {'pdf', 'docx'}
    MAX_CV_SIZE = 10 * 1024 * 1024
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=24)
    OPENAI_API_KEY = os.getenv('OPENAI_API_KEY', '').strip()
    KOKORO_MODEL_DIR = os.getenv('KOKORO_MODEL_DIR', '').strip()
    KOKORO_CPU_THREADS = int(os.getenv('KOKORO_CPU_THREADS', '4'))
    CORS_ORIGINS = [origin.strip().rstrip('/') for origin in os.getenv(
        'CORS_ORIGINS',
        'http://localhost:5173,http://localhost:3000,https://interview-nav.vercel.app',
    ).split(',') if origin.strip()]

