#!/bin/bash
# Double-click in Finder to start the app on a Mac. Close the Terminal window to stop it.
cd "$(dirname "$0")" || exit 1
echo "Thailand Hotspot Monitor · ระบบติดตามจุดความร้อน"
echo

# Already running? Then only open the page. Otherwise take the first free port.
port=""
for p in 8010 8011 8012 8013 8014 8015; do
  if curl -fs -m 3 "http://127.0.0.1:$p/api/update" 2>/dev/null | grep -q "thai-hotspot"; then
    echo "The app is already running. Opening http://127.0.0.1:$p"
    open "http://127.0.0.1:$p"
    exit 0
  fi
  if [ -z "$port" ] && ! nc -z 127.0.0.1 "$p" 2>/dev/null; then port=$p; fi
done
if [ -z "$port" ]; then
  echo "Ports 8010-8015 are all in use. Close another program and try again."
  read -r -p "Press Enter to close."
  exit 1
fi

# Find a Python that has shapely; on the first start, install it in .venv (this folder only).
py=""
for c in .venv/bin/python3 python3 /opt/homebrew/bin/python3 /usr/local/bin/python3 /usr/bin/python3; do
  if "$c" -c "import shapely" 2>/dev/null; then py=$c; break; fi
done
if [ -z "$py" ]; then
  echo "First start: installing what the app needs..."
  if python3 -m venv .venv && .venv/bin/python3 -m pip install --quiet "shapely==2.*"; then
    py=.venv/bin/python3
  else
    echo "Setup failed. Install Python from https://www.python.org/downloads/ and try again."
    read -r -p "Press Enter to close."
    exit 1
  fi
fi

echo "Downloading the latest hotspots (about 10-30 seconds)..."
"$py" scripts/fetch_firms.py || echo "Could not download new data. The app opens with the data from last time."
echo
echo "Keep this window open while you use the app. Close it to stop the app."
echo
exec "$py" scripts/dev_server.py "$port" --open
