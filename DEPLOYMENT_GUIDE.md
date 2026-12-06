# Interview Navigator deployment notes

Use the repository README for the existing deployment. The release uses the audio preparation below for scripted staging and the planned Oracle deployment.

## Prepare interviewer audio

- On the backend host, install `backend/requirements-audio.txt`. Put the full-precision `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [Kokoro model-files-v1.1 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) in a directory readable by the backend. Verify the release checksums and set `KOKORO_MODEL_DIR` to that directory. Keep those files outside the frontend bundle.
- The backend warms one shared voice model before accepting requests and exits on warm-up failure when the model directory is configured. It allows two concurrent synthesis requests. `KOKORO_CPU_THREADS` defaults to four ONNX CPU threads. Set it for the selected host's CPU allocation and test concurrent playback before making the app public. The frontend uses the signed-in session's audio route for personalized questions and its packaged clips for the guest sample.
- The browser plays each question from one complete clip. Standard Practice prepares the next clip during the current question. Time the first personalized question and newly generated follow-ups separately because they need synthesis after the text arrives.
- Use a test-only database and scripted provider for the staging walkthrough. Build staging with `VITE_INTERVIEW_FIXTURE=1` so the interface identifies scripted scores. Build public releases without that flag. Use `VITE_API_URL` and `CORS_ORIGINS` for each environment's endpoints.
