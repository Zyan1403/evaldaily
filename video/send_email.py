"""Email a rendered answers video as an attachment through Gmail SMTP (stdlib only).

  MAIL_ADDRESS=you@gmail.com MAIL_APP_PASSWORD=xxxx python3 video/send_email.py path/to/video.mp4

Sends from MAIL_ADDRESS to MAIL_ADDRESS. MAIL_APP_PASSWORD is a Google "app password", not the account password.
"""

import os
import re
import smtplib
import sys
from email.message import EmailMessage
from pathlib import Path


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 1
    video = Path(sys.argv[1])
    address = os.environ["MAIL_ADDRESS"].strip()
    password = os.environ["MAIL_APP_PASSWORD"].replace(" ", "").strip()

    m = re.search(r"day(\d+)-([a-z]+)(\d+)-answers", video.name)
    what = f"#{m.group(1)} ({m.group(2).capitalize()} {m.group(3)})" if m else video.name
    msg = EmailMessage()
    msg["From"] = address
    msg["To"] = address
    msg["Subject"] = f"evaldaily answers video {what}"
    body = f"Attached: {video.name} ({video.stat().st_size / 1e6:.1f} MB).\n"
    caption = video.with_name("caption.txt")  # written by video/social.py caption
    if caption.exists():
        body += f"\nCaption (copy for TikTok):\n\n{caption.read_text(encoding='utf-8')}\n"
    msg.set_content(body)
    msg.add_attachment(video.read_bytes(), maintype="video", subtype="mp4", filename=video.name)

    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=60) as s:
        s.login(address, password)
        s.send_message(msg)
    print(f"emailed {video.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
