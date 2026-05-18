#!/bin/bash
# Generate a self-signed certificate for local HTTPS development
# Required for video recording (getUserMedia needs HTTPS in most browsers)

mkdir -p "$(dirname "$0")/certs"

openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout "$(dirname "$0")/certs/key.pem" \
  -out "$(dirname "$0")/certs/cert.pem" \
  -subj "/C=US/ST=Dev/L=Local/O=JobPilot/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

echo "✓ Self-signed certificate generated in nginx/certs/"
echo "  cert.pem and key.pem are ready"
echo ""
echo "To use HTTPS locally:"
echo "  1. Run: docker-compose -f docker-compose.https.yml up"
echo "  2. Visit: https://localhost"
echo "  3. Accept the browser security warning (self-signed cert)"
