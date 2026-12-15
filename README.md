# ollama-violetized-webui
interface for ollama with choice features

Specifically it is necessary to be able to edit the chat history to keep the model on track and put only moderate the size of the context window.

### How to start

1. Clone this
1. Get Ollama running on 11434 (or ssh tunnel there)
1. in `/server`
   1. `cp .env.example .env`
      1. Edit `server/.env` setting the session secret
   1. `npm i`
   1. `cp users.json.example users.json`
      1. From `server/`, run this Bash command for each user. Type the password at the prompt and press Enter. Bash hides your input and keeps it out of shell history.

         ```bash
         (
           IFS= read -rs -p 'Password: ' password || exit 1
           printf '\n'
           [ -n "$password" ] || { echo 'Password cannot be empty.' >&2; exit 1; }
           printf '%s' "$password" | node --input-type=module -e "import bcrypt from 'bcrypt'; import { readFileSync } from 'node:fs'; console.log(bcrypt.hashSync(readFileSync(0), 10))"
         )
         ```

      1. Edit `server/users.json` and paste each user's hash into their `passwordHash` field.
   1. `node index.js`
1. in `/client`
   1. `npm i`
   1. `npm run dev`
1. Open http://localhost:5173 in browser
