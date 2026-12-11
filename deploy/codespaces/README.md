# Run the SiteSync demo free in GitHub Codespaces

GitHub Codespaces gives each personal account about 60 hours a month of a 2-core, 8 GB cloud machine for free. That is enough to run the whole demo (web app, API and Firebase emulators) in one container and share it with a public HTTPS link. No card is needed.

The Codespace uses the same container as the Docker demo in [deploy/hf-space](../hf-space/README.md); [.devcontainer/devcontainer.json](../../.devcontainer/devcontainer.json) builds and starts it for you.

## 1. Optional: turn on real AI

Without a key the demo uses mock AI, which returns a fixed sample result. For real video analysis:

1. On GitHub, open your profile picture > **Settings** > **Codespaces**.
2. Under **Secrets**, click **New secret**.
3. Name: `GEMINI_API_KEY`. Value: your Google AI Studio key. Under **Repository access**, pick this repository.
4. Click **Add secret**.

Never paste the key into a file, an issue or a chat. If the Codespace is already running, stop and start it again so it sees the secret.

## 2. Start the Codespace

1. Open the repository on GitHub.
2. Click **Code** > **Codespaces** > **Create codespace on main** (or on your branch).
3. Wait. The first start builds the demo image, which takes about 5 to 10 minutes. You can watch it in the **Terminal** panel (the `postStartCommand` log).
4. When it finishes, the terminal prints:

   ```
   SiteSync demo is running:
     https://<codespace-name>-7860.app.github.dev
   ```

## 3. Share the link

The script tries to make port 7860 public, so anyone with the link can open it without a GitHub account. If it says it could not:

1. Open the **Ports** tab (next to Terminal).
2. Right-click port **7860** > **Port Visibility** > **Public**.

Some organisations block public ports. Then create the Codespace from your personal fork instead.

Sign in with any demo account, password `demo1234`: `supervisor1@demo.test`, `supervisor2@demo.test`, `engineer@demo.test`, `owner@demo.test`, `admin@demo.test`.

## 4. Things to know

| Topic | What happens |
| --- | --- |
| Idle timeout | The Codespace stops after 30 minutes without activity in the editor; visits to the public link don't count. Set a longer timeout (up to 240 minutes) in GitHub **Settings** > **Codespaces** > **Default idle timeout** before a judging session. |
| Free hours | About 60 hours a month on 2 cores. Stop the Codespace when you are done: **Code** > **Codespaces** > **...** > **Stop codespace**. |
| Data | The demo data is reset every time the container starts. Uploaded videos are not kept. |
| Link | The link stays the same for the same Codespace, but only works while it is running. |
| Rate limit | Real AI is limited to 6 analyses an hour (`DEMO_MAX_ANALYSES_PER_HOUR`), so one visitor cannot use up the key. |

## Restart or troubleshoot

Run these in the Codespace terminal:

```bash
bash deploy/codespaces/start-demo.sh   # rebuild and restart the demo
docker logs -f sitesync                # follow the app logs
docker ps                              # check the container is running
```

If the page loads but uploads fail, check that you opened the `https://...app.github.dev` link, not `localhost`.
