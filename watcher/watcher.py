"""Cricket footage watcher (terminal only).

Polls a pulls folder (or a single match folder) and POSTs each new ball's camera
paths to scoring. Reconstructed from the Linux resources/cricket-watcher binary,
whose source is not in this repo. Detection rules and output match it; src/watcher.html
parses the printed lines, so keep their wording. Build with watcher/build.sh.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

CYAN, GREEN, YELLOW = "\033[96m", "\033[92m", "\033[93m"
RED, PURPLE, RESET, BOLD = "\033[91m", "\033[95m", "\033[0m", "\033[1m"

DEFAULT_API_URL = "http://127.0.0.1:3001/api/video_data"
VALID_EXTENSIONS = {".mp4", ".mkv", ".mov", ".avi"}
ZCAM_SUBFOLDERS = ("mp4", "MP4", "mkv", "MKV")

# Set by --subfolder: take videos only from this folder of each ball. None = detect the layout.
only_subfolder = None


def parse_args():
    p = argparse.ArgumentParser(description="Cricket Ball Footage Folder Watcher")
    p.add_argument("path", nargs="?", help="Path to watch (pull directory OR match directory)")
    p.add_argument("-p", "--path", dest="path_opt", help="Path to watch")
    p.add_argument("-a", "--api", default=DEFAULT_API_URL, help="Primary API URL")
    p.add_argument("-s", "--secondary-api", default="", help="Secondary API URL (default: none)")
    p.add_argument("-i", "--interval", type=float, default=1.5, help="Scan interval in seconds")
    p.add_argument("--subfolder", help="Only use this folder inside each ball, e.g. mp4 or rpi (default: detect)")
    p.add_argument("--include-old", action="store_true", help="Include pre-existing files on startup")
    p.add_argument("--no-gui", action="store_true", help="Accepted for compatibility; there is no GUI")
    return p.parse_args()


def send_post_request(url, payload, label="Local API"):
    try:
        req = urllib.request.Request(
            url, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req, timeout=5) as response:
            body = response.read().decode("utf-8")
            print(f"{GREEN}  ✓ [{label}] Response ({response.status}): {body}{RESET}")
    except urllib.error.HTTPError as e:
        print(f"{RED}  ✕ [{label}] HTTP Error {e.code}: {e.reason}{RESET}")
    except urllib.error.URLError as e:
        print(f"{RED}  ✕ [{label}] Failed to connect ({url}): {e.reason}{RESET}")
    except Exception as e:
        print(f"{RED}  ✕ [{label}] Error: {e}{RESET}")


def extract_ball_number(ball_name):
    digits = re.findall(r"\d+", str(ball_name))
    return int(digits[-1]) if digits else 0


def list_subdirs(path):
    return [d for d in os.listdir(path) if os.path.isdir(os.path.join(path, d))]


def get_video_files_in_dir(search_dir):
    try:
        # Dotfiles are skipped because macOS writes "._cam1.mp4" companions on
        # exFAT/SMB drives, which would otherwise be taken for the camera file.
        return [
            f for f in os.listdir(search_dir)
            if not f.startswith(".") and os.path.splitext(f.lower())[1] in VALID_EXTENSIONS
        ]
    except OSError:
        return []


def find_only_subfolder(ball_path):
    try:
        subs = [d for d in list_subdirs(ball_path) if d.lower() == only_subfolder.lower()]
    except OSError:
        return ""
    return next((d for d in subs if get_video_files_in_dir(os.path.join(ball_path, d))), "")


def is_ball_folder(folder_path):
    if not os.path.isdir(folder_path):
        return False
    if only_subfolder:
        return bool(find_only_subfolder(folder_path))
    try:
        if any(get_video_files_in_dir(os.path.join(folder_path, d)) for d in list_subdirs(folder_path)):
            return True
    except OSError:
        pass
    return bool(get_video_files_in_dir(folder_path))


def find_video_subfolder(ball_path):
    """Return (subfolder, is_emergent); subfolder is '' for videos directly in the ball folder."""
    for sub in ZCAM_SUBFOLDERS:
        if get_video_files_in_dir(os.path.join(ball_path, sub)):
            return sub, False
    try:
        subdirs = list_subdirs(ball_path)
    except OSError:
        subdirs = []
    # Stable sort: pull* folders first, listing order otherwise.
    for sub in sorted(subdirs, key=lambda d: not d.lower().startswith("pull")):
        if get_video_files_in_dir(os.path.join(ball_path, sub)):
            return sub, True
    return "", False


def find_camera_file(files, n):
    exact = {f"cam{n}", f"cam_{n}", f"camera{n}", f"camera_{n}", f"cam {n}", f"camera {n}", f"{n}"}
    endings = (f"cam{n}", f"camera{n}", f"cam_{n}", f"camera_{n}")
    for f in files:
        base = os.path.splitext(f.lower())[0]
        if base in exact or base.endswith(endings):
            return f
    return None


def inspect_ball_folder(match_name, ball_name, ball_path):
    if not os.path.isdir(ball_path):
        return None
    if only_subfolder:
        subfolder, is_emergent = find_only_subfolder(ball_path), False
        if not subfolder:
            return None
    else:
        subfolder, is_emergent = find_video_subfolder(ball_path)
    files = get_video_files_in_dir(os.path.join(ball_path, subfolder))
    if not files:
        return None

    # All six cameras are always reported; one with no file yet gets its expected name.
    cameras = {}
    for n in range(1, 7):
        name = find_camera_file(files, n) or (f"cam_{n}.mp4" if is_emergent else f"cam{n}.mp4")
        cameras[f"camera{n}"] = "/".join(p for p in (match_name, ball_name, subfolder, name) if p)

    return {
        "ball_no": extract_ball_number(ball_name),
        "ball_folder": ball_name,
        "match_id": match_name,
        "has_subfolder": bool(subfolder),
        "subfolder_name": subfolder,
        "is_emergent": is_emergent,
        "video_id": cameras,
    }


def build_payload(info):
    ball = {"ball_no": info["ball_no"], "video_id": info["video_id"]}
    return {**ball, "video_data": dict(ball)}


def is_emergent_match(match_path):
    try:
        return not any(
            os.path.isdir(os.path.join(match_path, b, sub))
            for b in list_subdirs(match_path) for sub in ZCAM_SUBFOLDERS
        )
    except OSError:
        return True


def process_match_directory(match_name, match_path, is_baseline=False):
    try:
        balls = sorted(list_subdirs(match_path), key=extract_ball_number)
    except OSError:
        return []
    # Emergent rigs: only the latest ball is live. The baseline still indexes all of them.
    if balls and not is_baseline and not only_subfolder and is_emergent_match(match_path):
        balls = balls[-1:]
    found = (inspect_ball_folder(match_name, b, os.path.join(match_path, b)) for b in balls)
    return [info for info in found if info]


def scan_watch_directory(watch_path, is_baseline=False):
    try:
        entries = list_subdirs(watch_path)
    except OSError:
        return []
    # The folder may be one match (its children are balls) or a folder of matches.
    if any(is_ball_folder(os.path.join(watch_path, e)) for e in entries):
        return process_match_directory(os.path.basename(watch_path), watch_path, is_baseline)
    results = []
    for entry in entries:
        results.extend(process_match_directory(entry, os.path.join(watch_path, entry), is_baseline))
    return results


def report_ball(info, payload):
    mode = "EMERGENT" if info["is_emergent"] else "Z-CAM"
    print(
        f"\n{PURPLE}[EVENT]{RESET} NEW COMPLETED BALL DETECTED [{mode}]: "
        f"{BOLD}{info['match_id']} / {info['ball_folder']}{RESET} -> Ball No: \033[32m{info['ball_no']}\033[0m"
    )
    print(f"  └─ Subfolder : {info['subfolder_name'] or 'None (direct in ball folder)'}")
    print(f"  └─ Payload   :\n{json.dumps(payload, indent=2)}")


def main():
    global only_subfolder
    # Finder-launched apps have no locale set, and the output is not ASCII.
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)

    args = parse_args()
    only_subfolder = args.subfolder
    watch_path = args.path_opt or args.path
    if not watch_path:
        sys.exit("Error: A target folder path is required.")
    watch_path = os.path.abspath(watch_path)
    if not os.path.exists(watch_path):
        print(f"{YELLOW}⚠️ Warning: Directory does not exist yet: {watch_path}{RESET}")
        print("Watcher will wait for directory to be created...\n")

    print(f"{CYAN}{'=' * 48}{RESET}")
    print(f"{CYAN}  🎥 CRICKET FOOTAGE WATCHER (PYTHON)  {RESET}")
    print(f"{CYAN}{'=' * 48}{RESET}")
    print(f"Watching Directory : {GREEN}{watch_path}{RESET}")
    print(f"Primary API        : {GREEN}{args.api}{RESET}")
    print(f"Secondary API      : {GREEN}{args.secondary_api}{RESET}")
    print(f"Video Folder       : {GREEN}{only_subfolder or 'auto-detect'}{RESET}")
    print(f"Polling Interval   : {GREEN}{args.interval}s{RESET}")
    old = "NO (--include-old)" if args.include_old else "YES (Only new activity triggered)"
    print(f"Ignore Old Files   : {GREEN}{old}{RESET}")
    print("-" * 48 + "\n")

    sent = {}

    def is_new(info, payload):
        key, text = f"{info['match_id']}/{info['ball_folder']}", json.dumps(payload, sort_keys=True)
        if sent.get(key) == text:
            return False
        sent[key] = text
        return True

    if not args.include_old and os.path.exists(watch_path):
        existing = scan_watch_directory(watch_path, is_baseline=True)
        for info in existing:
            is_new(info, build_payload(info))
        print(f"{GREEN}✓ Baseline scan complete. Ignored {len(existing)} existing ball folder(s).{RESET}\n")

    print("🚀 Watcher active! Listening strictly for NEW match/ball files and changes...\n")
    while True:
        time.sleep(args.interval)
        for info in scan_watch_directory(watch_path):
            payload = build_payload(info)
            if not is_new(info, payload):
                continue
            report_ball(info, payload)
            send_post_request(args.api, payload, "Primary API")
            if args.secondary_api and args.secondary_api != args.api:
                send_post_request(args.secondary_api, payload, "Secondary API")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print(f"\n{YELLOW}Watcher stopped by user.{RESET}")
