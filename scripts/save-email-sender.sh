#!/bin/bash
# Saves the Gmail account that sends sign-in codes to the macOS Keychain. Nothing is printed or written to a file.
set -euo pipefail
printf "Gmail address that sends the codes: "
read -r address
address="$(printf %s "$address" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
[[ "$address" =~ ^[a-z0-9.]+@gmail\.com$ ]] || { echo "That isn't a Gmail address. Nothing saved. Run this again."; exit 1; }
printf "App password (16 letters, hidden as you paste): "
read -rs password; echo
password="$(printf %s "$password" | tr -d '[:space:]')"
[[ "$password" =~ ^[a-z]{16}$ ]] || {
  echo "An app password is 16 lowercase letters. Your normal Gmail password won't work. Nothing saved. Run this again."; exit 1; }
security add-generic-password -U -a grade-a-plus -s grade-a-plus-email-sender -w "$address"
security add-generic-password -U -a grade-a-plus -s grade-a-plus-email-sender-password -w "$password"
echo "Saved to your Keychain. To use it on the live site, run ./scripts/push-auth-config.sh --yes"
