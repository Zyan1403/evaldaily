"""Caption + uploads for the daily answers video (used by the GitHub workflows; stdlib only).

  python3 video/social.py caption   VIDEO [--text "custom caption"]   -> writes caption.txt and title.txt next to VIDEO
  python3 video/social.py youtube   VIDEO   # uploads as PRIVATE (a draft you publish in YouTube Studio)
  python3 video/social.py tiktok    VIDEO   # sends to your TikTok inbox as a draft (add the caption in the app)
  python3 video/social.py ig-refresh        # renews the 60-day Instagram token and saves it back to GitHub
  python3 video/social.py instagram VIDEO   # publishes the Reel (only from the "Publish to Instagram" workflow)

Each platform is skipped (exit 0) until its secrets exist, so platforms can be set up one at a time.
Renewed tokens are saved with `gh secret set` using SECRETS_PAT (a fine-grained token with Secrets: write).
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
IG_VERSION = os.environ.get("IG_API_VERSION", "v24.0")


# ---- helpers -------------------------------------------------------------------------------------


class ApiError(RuntimeError):
    pass


def http(method: str, url: str, data: bytes | dict | None = None, headers: dict | None = None, timeout: int = 300):
    """Returns (status, headers, parsed JSON or raw text). dict data is form-encoded."""
    headers = dict(headers or {})
    if isinstance(data, dict):
        data = urllib.parse.urlencode(data).encode()
        headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body, status, hdrs = r.read(), r.status, r.headers
    except urllib.error.HTTPError as e:
        body, status, hdrs = e.read(), e.code, e.headers
    text = body.decode("utf-8", "replace")
    try:
        parsed = json.loads(text) if text else {}
    except json.JSONDecodeError:
        parsed = text
    if status >= 400:
        raise ApiError(f"{method} {url.split('?')[0]} -> HTTP {status}: {text[:500]}")
    return status, hdrs, parsed


def env(*names: str) -> dict | None:
    vals = {n: os.environ.get(n, "").strip() for n in names}
    missing = [n for n, v in vals.items() if not v]
    if missing:
        return None
    return vals


def skip(platform: str, names: tuple[str, ...]) -> int:
    print(f"::notice::{platform}: skipped, not set up yet (missing secrets: {', '.join(names)})")
    return 0


def save_secret(name: str, value: str) -> None:
    print(f"::add-mask::{value}")
    pat = os.environ.get("SECRETS_PAT", "").strip()
    if not pat:
        print(f"::warning::Renewed {name} could not be saved: add the SECRETS_PAT secret, or the login will expire.")
        return
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    subprocess.run(["gh", "secret", "set", name, "--repo", repo], input=value.encode(), check=True,
                   env={**os.environ, "GH_TOKEN": pat})
    print(f"saved renewed {name}")


def site_config() -> tuple[str, str]:
    text = (REPO / "site.config.ts").read_text(encoding="utf-8")
    name = re.search(r'shareName:\s*"([^"]+)"', text) or re.search(r'name:\s*"([^"]+)"', text)
    url = re.search(r'url:\s*"([^"]+)"', text)
    return name.group(1), url.group(1)


def video_info(video: Path) -> dict:
    m = re.search(r"-day(\d+)-([a-z]+)(\d+)-answers\.mp4$", video.name)
    if not m:
        raise SystemExit(f"unexpected video name: {video.name}")
    return {"number": int(m.group(1)), "mon": m.group(2).capitalize(), "day": int(m.group(3))}


def read_caption(video: Path) -> tuple[str, str]:
    return (video.with_name("caption.txt").read_text(encoding="utf-8"),
            video.with_name("title.txt").read_text(encoding="utf-8"))


# ---- caption -------------------------------------------------------------------------------------


def cmd_caption(video: Path, text: str | None) -> int:
    name, url = site_config()
    host = re.sub(r"^https?://", "", url).rstrip("/")
    i = video_info(video)
    if text and text.strip():
        caption = text.strip().replace("\\n", "\n")
    else:
        caption = (
            f"{name} #{i['number']}: the {i['mon']} {i['day']} boards, explained. How close were your guesses?\n\n"
            f"5 new positions every day. Guess the Stockfish eval at {host}\n\n"
            "#chess #chesspuzzle #stockfish #chesstok #chessgame"
        )
    title = f"{name} #{i['number']}: {i['mon']} {i['day']} answers explained #shorts"
    video.with_name("caption.txt").write_text(caption, encoding="utf-8")
    video.with_name("title.txt").write_text(title, encoding="utf-8")
    print(f"title: {title}\n---\n{caption}")
    return 0


# ---- YouTube -------------------------------------------------------------------------------------


def cmd_youtube(video: Path) -> int:
    names = ("YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN")
    s = env(*names)
    if not s:
        return skip("YouTube", names)
    _, _, tok = http("POST", "https://oauth2.googleapis.com/token", {
        "client_id": s["YT_CLIENT_ID"], "client_secret": s["YT_CLIENT_SECRET"],
        "refresh_token": s["YT_REFRESH_TOKEN"], "grant_type": "refresh_token"})
    access = tok["access_token"]
    caption, title = read_caption(video)
    clean = lambda t: t.replace("<", "").replace(">", "")
    tags = re.findall(r"#(\w+)", caption)
    meta = {
        "snippet": {"title": clean(title)[:100], "description": clean(caption)[:5000], "tags": tags, "categoryId": "20"},
        "status": {"privacyStatus": "private", "selfDeclaredMadeForKids": False},
    }
    size = video.stat().st_size
    _, hdrs, _ = http("POST", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
                      json.dumps(meta).encode(), {
                          "Authorization": f"Bearer {access}", "Content-Type": "application/json; charset=UTF-8",
                          "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size)})
    _, _, res = http("PUT", hdrs["Location"], video.read_bytes(),
                     {"Authorization": f"Bearer {access}", "Content-Type": "video/mp4"}, timeout=900)
    vid = res["id"]
    print(f"YouTube: uploaded as private. Publish it here: https://studio.youtube.com/video/{vid}/edit")
    summary(f"YouTube: uploaded as **private** → [open in YouTube Studio](https://studio.youtube.com/video/{vid}/edit)")
    return 0


# ---- TikTok --------------------------------------------------------------------------------------


def cmd_tiktok(video: Path) -> int:
    names = ("TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "TIKTOK_REFRESH_TOKEN")
    s = env(*names)
    if not s:
        return skip("TikTok", names)
    _, _, tok = http("POST", "https://open.tiktokapis.com/v2/oauth/token/", {
        "client_key": s["TIKTOK_CLIENT_KEY"], "client_secret": s["TIKTOK_CLIENT_SECRET"],
        "grant_type": "refresh_token", "refresh_token": s["TIKTOK_REFRESH_TOKEN"]})
    if "access_token" not in tok:
        raise ApiError(f"TikTok token refresh failed: {tok}")
    if tok.get("refresh_token") and tok["refresh_token"] != s["TIKTOK_REFRESH_TOKEN"]:
        save_secret("TIKTOK_REFRESH_TOKEN", tok["refresh_token"])
    access = tok["access_token"]
    size = video.stat().st_size
    _, _, init = http("POST", "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
                      json.dumps({"source_info": {"source": "FILE_UPLOAD", "video_size": size,
                                                  "chunk_size": size, "total_chunk_count": 1}}).encode(),
                      {"Authorization": f"Bearer {access}", "Content-Type": "application/json; charset=UTF-8"})
    if init.get("error", {}).get("code") not in (None, "ok"):
        raise ApiError(f"TikTok init failed: {init['error']}")
    http("PUT", init["data"]["upload_url"], video.read_bytes(), {
        "Content-Type": "video/mp4", "Content-Length": str(size), "Content-Range": f"bytes 0-{size - 1}/{size}"},
        timeout=900)
    print("TikTok: sent to your TikTok inbox. Open TikTok, tap the notification, paste the caption and post.")
    summary("TikTok: sent to your **TikTok inbox** as a draft. Open the notification in TikTok, paste the caption, post.")
    return 0


# ---- Instagram -----------------------------------------------------------------------------------


def cmd_ig_refresh() -> int:
    s = env("IG_ACCESS_TOKEN")
    if not s:
        return skip("Instagram token renewal", ("IG_ACCESS_TOKEN",))
    try:
        _, _, res = http("GET", "https://graph.instagram.com/refresh_access_token?" + urllib.parse.urlencode(
            {"grant_type": "ig_refresh_token", "access_token": s["IG_ACCESS_TOKEN"]}))
    except ApiError as e:  # e.g. the token is less than 24 h old; it still works
        print(f"::warning::Instagram token not renewed this time: {e}")
        return 0
    days = int(res.get("expires_in", 0)) // 86400
    if res.get("access_token") and res["access_token"] != s["IG_ACCESS_TOKEN"]:
        save_secret("IG_ACCESS_TOKEN", res["access_token"])
    print(f"Instagram token renewed, valid for {days} more days")
    return 0


def cmd_instagram(video: Path) -> int:
    s = env("IG_ACCESS_TOKEN")
    if not s:
        print("::error::Instagram isn't set up yet: add the IG_ACCESS_TOKEN secret (see DEPLOY.md).")
        return 1
    token = s["IG_ACCESS_TOKEN"]
    g = f"https://graph.instagram.com/{IG_VERSION}"
    _, _, me = http("GET", f"https://graph.instagram.com/me?fields=user_id,username&access_token={token}")
    uid = me["user_id"]
    caption, _ = read_caption(video)
    _, _, c = http("POST", f"{g}/{uid}/media", {
        "media_type": "REELS", "upload_type": "resumable", "caption": caption, "share_to_feed": "true",
        "access_token": token})
    container = c["id"]
    size = video.stat().st_size
    http("POST", f"https://rupload.facebook.com/ig-api-upload/{IG_VERSION}/{container}", video.read_bytes(), {
        "Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size)}, timeout=900)
    for _ in range(60):  # Instagram processes the video; usually well under a minute
        _, _, st = http("GET", f"{g}/{container}?fields=status_code,status&access_token={token}")
        if st.get("status_code") == "FINISHED":
            break
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise ApiError(f"Instagram could not process the video: {st}")
        time.sleep(10)
    else:
        raise ApiError("Instagram was still processing after 10 minutes")
    _, _, pub = http("POST", f"{g}/{uid}/media_publish", {"creation_id": container, "access_token": token})
    _, _, info = http("GET", f"{g}/{pub['id']}?fields=permalink&access_token={token}")
    link = info.get("permalink", "")
    print(f"Instagram: published to @{me.get('username')}: {link}")
    summary(f"Instagram: **published** → {link}")
    return 0


# ---- main ----------------------------------------------------------------------------------------


def summary(line: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(line + "\n\n")


def main(argv: list[str]) -> int:
    if not argv or argv[0] not in ("caption", "youtube", "tiktok", "ig-refresh", "instagram"):
        print(__doc__, file=sys.stderr)
        return 1
    cmd = argv[0]
    if cmd == "ig-refresh":
        return cmd_ig_refresh()
    video = Path(argv[1])
    if cmd == "caption":
        text = argv[argv.index("--text") + 1] if "--text" in argv else None
        return cmd_caption(video, text)
    try:
        return {"youtube": cmd_youtube, "tiktok": cmd_tiktok, "instagram": cmd_instagram}[cmd](video)
    except (ApiError, KeyError) as e:
        print(f"::error::{cmd}: {e}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
