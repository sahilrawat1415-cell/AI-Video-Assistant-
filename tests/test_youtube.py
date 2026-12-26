import os
import unittest
from unittest.mock import patch
import api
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

    @patch.dict(os.environ, CAPTION_FALLBACK="true", FREETRANSCRIPT_API_KEY="test-only",
                GROQ_API_KEY="")
    @patch("utils.youtube.requests.get")
    @patch("utils.youtube.YouTubeTranscriptApi", side_effect=RuntimeError)
    @patch("core.rag_engine.build_vector_store", side_effect=RuntimeError)
    @patch("api.process_input", side_effect=AssertionError("unexpected audio download"))
    @patch.dict(api._state)
    def test_api_without_direct_captions_or_groq(self, audio, vector, youtube, http):
        http.return_value.json.return_value = {"transcript": [
            {"text": "We decided to ship Friday.", "start": 3661.5, "duration": 2}]}
        result = api.run_video_ingestion("https://youtu.be/jNQXAC9IVRw?si=private", "hinglish")
        self.assertEqual(result["video_id"], "jNQXAC9IVRw")
        self.assertIn("[01:01:01]", result["timestamped_transcript"])
        self.assertIn("Friday", api.run_rag_query("ship")["answer"])
        self.assertIn("Friday", result["key_decisions"])
        self.assertNotIn("transcript", api._state["last_result"])
        self.assertEqual(api.pipeline_status()["video_id"], result["video_id"])
        http.assert_called_once_with("https://api.freetranscriptapi.com/v1/transcript",
                                     params={"video_url": "jNQXAC9IVRw", "lang": "hi"},
                                     headers={"Authorization": "Bearer test-only"}, timeout=18)
        audio.assert_not_called()

    @patch("core.vector_store.HuggingFaceEmbeddings")
    def test_embeddings_loaded_once(self, embeddings):
        from core.vector_store import get_embeddings
        get_embeddings.cache_clear()
        self.addCleanup(get_embeddings.cache_clear)
        self.assertIs(get_embeddings(), get_embeddings())
        embeddings.assert_called_once()
