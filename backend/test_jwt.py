"""Optional JWT diagnostic. Run directly to verify signing and expiration."""

from flask_jwt_extended import create_access_token, decode_token


def main():
    from app import app

    with app.app_context():
        token = decode_token(create_access_token(identity='diagnostic'))
        if token.get('sub') != 'diagnostic' or token.get('exp', 0) <= token.get('iat', 0):
            print('JWT identity or expiration check failed.')
            return 1
    print('JWT signing and expiration check passed.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
