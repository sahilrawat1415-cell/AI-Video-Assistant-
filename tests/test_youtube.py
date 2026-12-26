import os
import unittest
from unittest.mock import patch
from pathlib import Path
from streamlit.testing.v1 import AppTest
from core.transcriber import get_youtube_transcript
from utils.youtube import extract_youtube_id, fetch_captions


class YouTubeTests(unittest.TestCase):
    def test_ids(self):
        for source in ("jNQXAC9IVRw", "https://youtu.be/jNQXAC9IVRw?t=12",
                       "m.youtube.com/watch?list=x&v=jNQXAC9IVRw#t=5",
                       "https://www.youtube.com/live/jNQXAC9IVRw?si=abc",
                       "www.youtube-nocookie.com/embed/jNQXAC9IVRw",
                       "youtube.com/shorts/jNQXAC9IVRw/"):
            self.assertEqual(extract_youtube_id(source), "jNQXAC9IVRw")
        for source in ("notyoutube.com/watch?v=jNQXAC9IVRw", "youtube.com/watch?v=xyz",
                       "youtube.com/playlist?list=abc", "youtu.be/../something",
                       "file:///test.mov", "https://youtu.be/jNQXAC9IVRw/foo"):
            self.assertFalse(extract_youtube_id(source))

    @patch("utils.youtube.requests.get")
    @patch("utils.youtube.YouTubeTranscriptApi")
    def test_direct(self, api, http):
        track = api.return_value.list.return_value = [unittest.mock.Mock(language_code="en")]
        track[0].fetch.return_value.to_raw_data.return_value = [
            {"text": "One\nline", "start": 62.1, "duration": 1.7}]
        self.assertEqual(get_youtube_transcript("jNQXAC9IVRw").timestamped_text, "[01:02] One line")
        http.assert_not_called()

    @patch.dict(os.environ, CAPTION_FALLBACK="false", FREETRANSCRIPT_API_KEY="test-only")
    @patch("utils.youtube.YouTubeTranscriptApi", side_effect=RuntimeError)
    @patch("utils.youtube.requests.get")
    def test_opt_out(self, http, api):
        self.assertEqual(fetch_captions("jNQXAC9IVRw", "english"), [])
        http.assert_not_called()

    @patch.dict(os.environ, CAPTION_FALLBACK="true", FREETRANSCRIPT_API_KEY="")
    @patch("utils.youtube.YouTubeTranscriptApi", side_effect=RuntimeError)
    @patch("utils.youtube.requests.get")
    def test_no_anonymous_requests(self, http, api):
        self.assertEqual(fetch_captions("jNQXAC9IVRw", "english"), [])
        http.assert_not_called()

    @patch("sys.argv", ["app.py"])
    def test_hosted_entrypoint_is_inactive(self):
        app = AppTest.from_file(str(Path(__file__).resolve().parents[1] / "app.py"))
        app.run()
        self.assertFalse(app.exception)
        self.assertFalse(app.radio)
        self.assertFalse(app.button)
        self.assertFalse(app.text_input)

    @patch("sys.argv", ["app.py", "--local"])
    @patch.dict(os.environ, CAPTION_FALLBACK="true", FREETRANSCRIPT_API_KEY="test-only")
    @patch("utils.youtube.requests.get")
    @patch("utils.youtube.YouTubeTranscriptApi", side_effect=RuntimeError)
    @patch("core.extractor._get_groq_api_key", return_value=None)
    @patch("core.rag_engine.build_vector_store", side_effect=RuntimeError)
    @patch("core.vector_store.list_indexed_videos", return_value=[])
    @patch("utils.audio_processor.process_input", side_effect=AssertionError("unexpected audio download"))
    def test_streamlit_without_direct_captions_or_groq(self, audio, catalog, vector, key, api, http):
        http.return_value.status_code = 503  # Disable local FastAPI discovery.
        http.return_value.json.return_value = {"transcript": [
            {"text": "We decided to ship Friday.", "start": 3661.5, "duration": 2}]}
        app = AppTest.from_file(str(Path(__file__).resolve().parents[1] / "app.py"), default_timeout=40)
        app.run()
        self.assertFalse(app.exception)
        app.radio(key="front_input_mode").set_value("YouTube / Local Path").run()
        app.text_input(key="front_source_input").set_value("https://youtu.be/jNQXAC9IVRw?si=private")
        app.selectbox(key="front_lang_key").select("hinglish")
        app.button(key="front_run_yt_btn").click().run()
        self.assertFalse(app.exception)
        self.assertFalse(app.error)
        result = app.session_state["result"]
        self.assertEqual(result["video_id"], "jNQXAC9IVRw")
        self.assertIn("[01:01:01]", result["transcript"])
        self.assertIn("Friday", result["rag_chain"].invoke("ship"))
        self.assertIn("Friday", result["key_decisions"])
        http.assert_any_call("https://api.freetranscriptapi.com/v1/transcript",
                             params={"video_url": "jNQXAC9IVRw", "lang": "hi"},
                             headers={"Authorization": "Bearer test-only"}, timeout=18)
        audio.assert_not_called()
