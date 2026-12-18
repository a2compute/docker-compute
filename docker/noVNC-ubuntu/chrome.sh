#!/bin/bash

set -e


# Do not run the entire script with sudo. Your script already uses sudo where root privileges are needed.
# So use: ./install-chrome.sh
# or: bash install-chrome.sh
# rather than: sudo ./install-chrome.sh


echo "=== Running as: $(whoami) ==="
echo "=== HOME: $HOME ==="

# Download Chrome
echo "=== Downloading Google Chrome ==="

sudo wget -O /tmp/google-chrome-stable_current_amd64.deb \
    https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb

# Install Chrome
echo "=== Installing Google Chrome ==="

sudo apt install -y /tmp/google-chrome-stable_current_amd64.deb

echo "=== Chrome installation completed ==="

# Create directories
echo "=== Creating directories ==="

mkdir -p "$HOME/Desktop"
mkdir -p "$HOME/.local/share/applications"

echo "=== Desktop directory: $HOME/Desktop ==="

# Create desktop launcher
cat > "$HOME/Desktop/google-chrome.desktop" << 'EOF'
[Desktop Entry]
Version=1.0
Type=Application
Name=Google Chrome
Comment=Access the Internet
Exec=google-chrome --no-sandbox %U
Icon=google-chrome
Terminal=false
Categories=Network;WebBrowser;
EOF

echo "=== Desktop file created ==="

# Verify it actually exists
if [ -f "$HOME/Desktop/google-chrome.desktop" ]; then
    echo "SUCCESS: $HOME/Desktop/google-chrome.desktop exists"
else
    echo "ERROR: Desktop file was NOT created"
    exit 1
fi

chmod +x "$HOME/Desktop/google-chrome.desktop"

cp "$HOME/Desktop/google-chrome.desktop" \
   "$HOME/.local/share/applications/google-chrome.desktop"

echo "=== Desktop file copied to applications ==="

echo "=== SCRIPT FINISHED ==="