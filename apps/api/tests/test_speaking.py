import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models import CEFRLevel, Language, Word
from app.services.ai_service import ai_service
from app.services.stt_service import stt_service
from app.services.tts_service import tts_service


@pytest.fixture
def mock_offline_ai(monkeypatch):
    async def no_llm(*args, **kwargs):
        return None, "template/fallback-engine", "internal"

    async def no_tts(*args, **kwargs):
        return None

    monkeypatch.setattr(ai_service, "_call_llm_json", no_llm)
    monkeypatch.setattr(tts_service, "generate_audio", no_tts)
    monkeypatch.setattr(tts_service, "generate_story_audio", no_tts)


@pytest.mark.asyncio
async def test_speaking_prompt_prepare_caching_and_variants(client, mock_offline_ai):
    payload = {
        "source_type": "topic",
        "origin_language_code": "id",
        "target_language_code": "de",
        "cefr_level": "B1",
        "topic_hint": "Ordering breakfast in Munich",
    }
    res1 = await client.post("/api/v1/speaking/prompts/prepare", json=payload)
    assert res1.status_code == 200
    p1 = res1.json()
    assert p1["cefr_level"] == "B1"
    assert p1["source_type"] == "topic"
    assert len(p1["guiding_questions"]) >= 1
    assert len(p1["word_bank"]["verbs"]) >= 1
    assert len(p1["word_bank"]["nouns"]) >= 1
    assert len(p1["word_bank"]["adjectives"]) >= 1
    assert len(p1["word_bank"]["connectors"]) >= 1
    assert len(p1["word_bank"]["verbs"][0]["variants"]) >= 1

    # Second call with same inputs hits DB cache
    res2 = await client.post("/api/v1/speaking/prompts/prepare", json=payload)
    assert res2.status_code == 200
    assert res2.json()["id"] == p1["id"]

    # Force regenerate creates a fresh prompt record
    res3 = await client.post(
        "/api/v1/speaking/prompts/prepare",
        json={**payload, "force_regenerate": True},
    )
    assert res3.status_code == 200
    assert res3.json()["id"] != p1["id"]


@pytest.mark.asyncio
async def test_speaking_prompt_sources_story_words_and_flashcards(client, db_session, mock_offline_ai):
    # 1. Story source
    story_res = await client.post(
        "/api/v1/stories/generate",
        json={
            "cefr_level": "A2",
            "category_slug": "travel",
            "topic_hint": "Berlin coffee",
            "target_language_code": "de",
            "origin_language_code": "id",
        },
    )
    assert story_res.status_code == 200
    story = story_res.json()

    story_prompt_res = await client.post(
        "/api/v1/speaking/prompts/prepare",
        json={
            "source_type": "story",
            "story_id": story["id"],
            "origin_language_code": "id",
            "target_language_code": "de",
            "cefr_level": "A2",
        },
    )
    assert story_prompt_res.status_code == 200
    assert story_prompt_res.json()["story_id"] == story["id"]

    # 2. Flashcard source (save one story vocab first)
    vocab_id = story["vocabulary"][0]["id"]
    fc_res = await client.post("/api/v1/flashcards", json={"vocabulary_id": vocab_id})
    assert fc_res.status_code == 200
    fc_id = fc_res.json()["id"]

    fc_prompt_res = await client.post(
        "/api/v1/speaking/prompts/prepare",
        json={
            "source_type": "flashcards",
            "flashcard_ids": [fc_id],
            "origin_language_code": "id",
            "target_language_code": "de",
            "cefr_level": "A2",
        },
    )
    assert fc_prompt_res.status_code == 200
    wb = fc_prompt_res.json()["word_bank"]
    all_bank_items = wb["verbs"] + wb["nouns"] + wb["adjectives"] + wb["connectors"]
    assert any(item.get("flashcard_id") == fc_id for item in all_bank_items)

    # 3. Words dictionary source
    de_lang = (await db_session.execute(select(Language).where(Language.code == "de"))).scalar_one()
    word = Word(
        language_id=de_lang.id,
        lemma="Bahnhof",
        normalized_level=CEFRLevel.A1,
        part_of_speech="noun",
        gender="der",
        translation="Stasiun kereta",
        example_sentence="Der Zug fährt vom Bahnhof ab.",
    )
    db_session.add(word)
    await db_session.commit()
    await db_session.refresh(word)

    words_prompt_res = await client.post(
        "/api/v1/speaking/prompts/prepare",
        json={
            "source_type": "words",
            "word_ids": [word.id],
            "origin_language_code": "id",
            "target_language_code": "de",
            "cefr_level": "A1",
        },
    )
    assert words_prompt_res.status_code == 200
    nouns = words_prompt_res.json()["word_bank"]["nouns"]
    assert any(n["word"].lower() == "bahnhof" for n in nouns)


@pytest.mark.asyncio
async def test_speaking_transcribe_validation_and_4mb_limit(client, monkeypatch):
    # Ensure >256KB audio payload succeeds (proving middleware exception for /transcribe)
    async def mock_groq(
        self,
        *,
        url,
        api_key,
        model,
        audio_bytes,
        filename,
        mime_type,
        iso_lang,
        hint_prompt,
        provider_name,
        client_duration_seconds,
    ):
        return {
            "transcript": "Ich bestelle heute einen Kaffee am Bahnhof.",
            "duration_seconds": 15.0,
            "word_count": 7,
            "words_per_minute": 28.0,
            "pause_count": 1,
            "stt_provider": "groq",
            "language_detected": iso_lang,
        }

    prev_key = settings.groq_api_key
    settings.groq_api_key = "test-groq-key"
    monkeypatch.setattr(stt_service, "_transcribe_openai_compatible", mock_groq.__get__(stt_service))

    try:
        medium_audio = b"\x1a\x45\xdf\xa3" + (b"0" * 350_000)  # 350 KB > 256 KB JSON limit
        res = await client.post(
            "/api/v1/speaking/transcribe",
            data={"language_code": "de"},
            files={"audio": ("sample.webm", medium_audio, "audio/webm")},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["stt_provider"] == "groq"
        assert body["word_count"] == 7
        assert body["words_per_minute"] == 28.0
        assert body["pause_count"] == 1

        # Reject invalid extension/mime
        bad_mime = await client.post(
            "/api/v1/speaking/transcribe",
            data={"language_code": "de"},
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_mime.status_code == 422

        # Reject > 4 MB payload with 413
        too_big = b"0" * (settings.max_audio_upload_bytes + 1024)
        oversize = await client.post(
            "/api/v1/speaking/transcribe",
            data={"language_code": "de"},
            files={"audio": ("huge.webm", too_big, "audio/webm")},
        )
        assert oversize.status_code == 413
    finally:
        settings.groq_api_key = prev_key


@pytest.mark.asyncio
async def test_speaking_evaluate_variant_matching_delta_and_journey_sync(client, mock_offline_ai):
    # Generate a journey and locate its Phase 1 speaking_practice step
    journey = (
        await client.post(
            "/api/v1/journeys/generate",
            json={
                "purpose": "Ausbildung Hospitality",
                "clarifications": [],
                "cefr_level": "B1",
                "origin_language_code": "id",
                "target_language_code": "de",
            },
        )
    ).json()

    speaking_step = next(
        s for s in journey["phases"][0]["steps"] if s["step_type"] == "speaking_practice"
    )

    # Prepare step via journey endpoint -> returns prepared prompt
    prep_step = await client.post(
        f"/api/v1/journeys/{journey['id']}/steps/{speaking_step['id']}/prepare"
    )
    assert prep_step.status_code == 200

    prompt = (
        await client.post(
            "/api/v1/speaking/prompts/prepare",
            json={
                "source_type": "journey_step",
                "journey_step_id": speaking_step["id"],
                "origin_language_code": "id",
                "target_language_code": "de",
                "cefr_level": "B1",
            },
        )
    ).json()

    # Speak using a variant/inflected form from the word bank
    wb = prompt["word_bank"]
    sample_items = (wb["verbs"] + wb["nouns"])[:3]
    spoken_tokens = [
        item["variants"][0] if item.get("variants") else item["word"] for item in sample_items
    ]
    transcript_1 = (
        f"Guten Tag! Willkommen im Hotel. {' '.join(spoken_tokens)}. "
        "Ich helfe Ihnen heute gern beim Check-in und wünsche einen guten Tag."
    )

    eval1 = await client.post(
        "/api/v1/speaking/evaluate",
        json={
            "prompt_id": prompt["id"],
            "transcript": transcript_1,
            "duration_seconds": 30.0,
            "words_per_minute": 40.0,
            "pause_count": 1,
            "stt_provider": "mock-stt",
        },
    )
    assert eval1.status_code == 200
    a1 = eval1.json()
    assert 0 <= a1["overall_score"] <= 100
    assert (
        a1["overall_score"]
        == a1["rubric_scores"]["task_coherence"]
        + a1["rubric_scores"]["grammar_inflection"]
        + a1["rubric_scores"]["vocabulary_range"]
        + a1["rubric_scores"]["naturalness_clarity"]
    )
    assert a1["performed_cefr"]
    assert len(a1["vocab_used"]) >= 1
    assert a1["progress_delta"]["baseline_attempt_count"] == 0
    assert a1["journey_step_completed"] is (a1["overall_score"] >= 60)

    # Second attempt produces a personal progress delta
    eval2 = await client.post(
        "/api/v1/speaking/evaluate",
        json={
            "prompt_id": prompt["id"],
            "transcript": f"{transcript_1} Außerdem ist das Frühstück ab sieben Uhr.",
            "duration_seconds": 35.0,
            "words_per_minute": 52.0,
            "pause_count": 0,
            "stt_provider": "mock-stt",
        },
    )
    assert eval2.status_code == 200
    a2 = eval2.json()
    assert a2["progress_delta"]["baseline_attempt_count"] == 1
    assert a2["progress_delta"]["score_delta"] is not None
    assert a2["progress_delta"]["wpm_delta"] == 12.0

    # History, Stats & Progress integration
    hist = await client.get("/api/v1/speaking/history?target_language_code=de")
    assert hist.status_code == 200
    assert len(hist.json()) == 2

    stats = await client.get("/api/v1/speaking/stats?target_language_code=de")
    assert stats.status_code == 200
    stats_body = stats.json()
    assert stats_body["total_sessions"] == 2
    assert stats_body["average_score"] is not None
    assert len(stats_body["score_trend"]) == 2
    assert len(stats_body["top_error_tags"]) >= 1

    progress = (await client.get("/api/v1/progress?origin_language_code=id&target_language_code=de")).json()
    assert progress["total_speaking_sessions"] == 2
    assert progress["average_speaking_score"] is not None
    assert progress["current_streak_days"] >= 1


@pytest.mark.asyncio
async def test_speaking_flashcard_boost_idempotency(client, mock_offline_ai):
    story = (
        await client.post(
            "/api/v1/stories/generate",
            json={
                "cefr_level": "A1",
                "category_slug": "travel",
                "target_language_code": "de",
                "origin_language_code": "id",
            },
        )
    ).json()
    vocab_item = story["vocabulary"][0]
    fc = (await client.post("/api/v1/flashcards", json={"vocabulary_id": vocab_item["id"]})).json()

    prompt = (
        await client.post(
            "/api/v1/speaking/prompts/prepare",
            json={
                "source_type": "flashcards",
                "flashcard_ids": [fc["id"]],
                "origin_language_code": "id",
                "target_language_code": "de",
                "cefr_level": "A1",
            },
        )
    ).json()

    attempt = (
        await client.post(
            "/api/v1/speaking/evaluate",
            json={
                "prompt_id": prompt["id"],
                "transcript": f"Heute spreche ich über {vocab_item['word']} und danke sehr.",
                "duration_seconds": 20.0,
                "words_per_minute": 35.0,
                "pause_count": 0,
            },
        )
    ).json()
    assert fc["id"] in attempt["boostable_flashcard_ids"]

    boost1 = await client.post(f"/api/v1/speaking/attempts/{attempt['id']}/boost-flashcards")
    assert boost1.status_code == 200
    assert boost1.json()["boosted_count"] >= 1
    assert boost1.json()["already_boosted"] is False

    # Second boost call is idempotent
    boost2 = await client.post(f"/api/v1/speaking/attempts/{attempt['id']}/boost-flashcards")
    assert boost2.status_code == 200
    assert boost2.json()["already_boosted"] is True
    assert boost2.json()["boosted_count"] == 0
