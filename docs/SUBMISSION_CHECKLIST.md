# Round 2 submission checklist (deadline 30 Nov, 11:59 pm, one submission only)

## 1. GitHub (public)
- [ ] `git init && git add . && git commit -m "TransitVoice AI"`
- [ ] Create a **public** repo, push: `git remote add origin <url> && git push -u origin main`
- [ ] No `.env` committed (it is in `.gitignore`); `.env.example` is present
- [ ] `docker-compose.yml` has `ports: - "3000:80"`
- [ ] Open the repo in a private window to confirm it is public

## 2. Clean-start test (do not skip)
- [ ] `git clone <your repo> /tmp/test && cd /tmp/test && docker compose up --build`
- [ ] http://localhost:3000 shows the mic screen (not a default nginx page)
- [ ] Ask a friend to do the same on their machine
- [ ] `npm install && npm test` passes (27 tests)

## 3. Demo video
- [ ] Follow `docs/DEMO_SCRIPT.md`, under 3:00, public or unlisted
- [ ] Plays when logged out

## 4. Pitch deck
- [ ] `TransitVoice-AI-Pitch.pdf` (text-based, covers all 4 required points)
- [ ] Open it, select text to confirm it is real text, not pictures
- [ ] Replace any number you cannot source (Chennai ridership is your Round 1 estimate)

## 5. Optional live link
- [ ] Needs HTTPS for the microphone. Easy options: Render, Railway or Fly.io from the repo Dockerfile. Skip if short on time; it is only a small bonus.

## 6. Submit
- [ ] Dashboard > Start your submission > paste GitHub link, YouTube link, upload PDF
- [ ] Submit once, before the deadline, with time to spare
