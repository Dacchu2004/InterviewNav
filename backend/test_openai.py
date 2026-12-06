"""Optional connectivity diagnostic. Run directly to make a TLS-verified library request."""

from openai import APIError, OpenAI

from config import Config


def main():
    if not Config.OPENAI_API_KEY:
        print('OPENAI_API_KEY is missing.')
        return 1
    try:
        with OpenAI(api_key=Config.OPENAI_API_KEY, timeout=15, max_retries=0) as client:
            client.models.list()
    except APIError as error:
        print(f'OpenAI connectivity check failed ({type(error).__name__}).')
        return 1
    print('OpenAI connectivity check passed.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
