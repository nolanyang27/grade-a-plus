#!/bin/bash
# Saves the Google OAuth client ID and secret to the macOS Keychain. Nothing is printed or written to a file.
set -euo pipefail
printf "Google client ID (ends in .apps.googleusercontent.com): "
read -r id
[[ "$id" =~ ^[0-9]+-[A-Za-z0-9_]+\.apps\.googleusercontent\.com$ ]] || { echo "That doesn't look like a client ID. Nothing saved."; exit 1; }
printf "Google client secret (hidden as you paste): "
read -rs secret; echo
[ "${#secret}" -ge 20 ] || { echo "That looks too short for a client secret. Nothing saved."; exit 1; }
security add-generic-password -U -a grade-a-plus -s grade-a-plus-google-client-id -w "$id"
security add-generic-password -U -a grade-a-plus -s grade-a-plus-google-client-secret -w "$secret"
echo "Saved to your Keychain. You're done with this step."
