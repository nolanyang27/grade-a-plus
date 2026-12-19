#!/bin/bash
# Saves the Microsoft sign-in app's ID and secret to the macOS Keychain. Nothing is printed or written to a file.
set -euo pipefail
guid='^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
printf "Application (client) ID: "
read -r id
id="$(printf %s "$id" | tr -d '[:space:]')"
[[ "$id" =~ $guid ]] || { echo "That doesn't look like a client ID. Nothing saved. Run this again."; exit 1; }
printf "Client secret Value (hidden as you paste): "
read -rs secret; echo
secret="$(printf %s "$secret" | tr -d '[:space:]')"
[[ "$secret" =~ $guid ]] && { echo "That's the Secret ID. Copy the Value column instead. Nothing saved. Run this again."; exit 1; }
[ "${#secret}" -ge 30 ] || { echo "That looks too short for a secret. Nothing saved. Run this again."; exit 1; }
security add-generic-password -U -a grade-a-plus -s grade-a-plus-microsoft-client-id -w "$id"
security add-generic-password -U -a grade-a-plus -s grade-a-plus-microsoft-client-secret -w "$secret"
echo "Saved to your Keychain. To turn sign-in on, run ./scripts/push-auth-config.sh --yes"
