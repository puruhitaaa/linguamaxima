from unittest.mock import AsyncMock, patch

import pytest

from app.core.config import settings
from app.core.rate_limit import generation_rate_limiter, tts_rate_limiter


@pytest.mark.asyncio
async def test_destructive_auth_toggle_and_ai_public_default(client, monkeypatch):
    """Destructive DELETE routes honor API_ADMIN_TOKEN while AI remains open unless PROTECT_AI_GENERATION=true."""
    monkeypatch.setattr(settings, "api_admin_token", "super-secret-token")
    monkeypatch.setattr(settings, "protect_destructive_routes", True)
    monkeypatch.setattr(settings, "protect_ai_generation", False)

    # Unauthenticated DELETE must fail with 401 when API_ADMIN_TOKEN is set
    unauth_del = await client.delete("/api/v1/flashcards/999999")
    assert unauth_del.status_code == 401

    wrong_del = await client.delete(
        "/api/v1/flashcards/999999",
        headers={"Authorization": "Bearer wrong-token"},
    )
    assert wrong_del.status_code == 401

    # Valid Bearer token passes auth check and reaches 404 for nonexistent card
    auth_del = await client.delete(
        "/api/v1/flashcards/999999",
        headers={"Authorization": "Bearer super-secret-token"},
    )
    assert auth_del.status_code == 404

    # AI route remains open by default (PROTECT_AI_GENERATION=false)
    generation_rate_limiter.reset()
    clarify_open = await client.post(
        "/api/v1/journeys/clarify",
        json={"purpose": "Hotel check-in dialogues", "origin_language_code": "en", "target_language_code": "de"},
    )
    assert clarify_open.status_code == 200

    # Enabling PROTECT_AI_GENERATION=true enforces Bearer token on AI endpoints
    monkeypatch.setattr(settings, "protect_ai_generation", True)
    clarify_locked = await client.post(
        "/api/v1/journeys/clarify",
        json={"purpose": "Hotel check-in dialogues", "origin_language_code": "en", "target_language_code": "de"},
    )
    assert clarify_locked.status_code == 401


@pytest.mark.asyncio
async def test_route_group_ai_rate_limit_and_tts_voice_allowlist(client, monkeypatch):
    """Rate limit buckets share quota across all AI generation endpoints, and TTS enforces a voice allowlist."""
    monkeypatch.setattr(settings, "generation_rate_limit", 2)
    monkeypatch.setattr(settings, "protect_ai_generation", False)
    generation_rate_limiter.reset()
    tts_rate_limiter.reset()

    r1 = await client.post(
        "/api/v1/journeys/clarify",
        json={"purpose": "Nursing shifts", "origin_language_code": "en", "target_language_code": "de"},
    )
    assert r1.status_code == 200

    r2 = await client.post(
        "/api/v1/journeys/preview-prompt",
        json={"purpose": "Nursing shifts", "origin_language_code": "en", "target_language_code": "de"},
    )
    assert r2.status_code == 200

    # 3rd AI call across another route in the same minute triggers 429
    r3 = await client.post(
        "/api/v1/stories/generate",
        json={"origin_language_code": "en", "target_language_code": "de", "cefr_level": "A1"},
    )
    assert r3.status_code == 429
    generation_rate_limiter.reset()

    # Invalid TTS voice rejected with 422
    bad_voice = await client.post(
        "/api/v1/tts/generate",
        json={"text": "Hallo Welt", "language": "de", "voice": "evil-custom-voice"},
    )
    assert bad_voice.status_code == 422

    # Valid TTS voice passes
    with patch(
        "app.services.tts_service.tts_service.generate_audio",
        new=AsyncMock(return_value="/api/v1/media/audio/ok.mp3"),
    ):
        good_voice = await client.post(
            "/api/v1/tts/generate",
            json={"text": "Hallo Welt", "language": "de", "voice": "de-DE-KatjaNeural"},
        )
        assert good_voice.status_code == 200


@pytest.mark.asyncio
async def test_journey_flashcard_snapshot_survival_and_language_scope(client, monkeypatch):
    """Deleting a Learning Journey preserves saved journey flashcards via snapshots and language scope."""
    monkeypatch.setattr(settings, "api_admin_token", "")
    monkeypatch.setattr(settings, "protect_ai_generation", False)
    generation_rate_limiter.reset()

    gen_res = await client.post(
        "/api/v1/journeys/generate",
        json={
            "purpose": "Ausbildung Hotellerie",
            "cefr_level": "A2",
            "origin_language_code": "id",
            "target_language_code": "de",
        },
    )
    assert gen_res.status_code == 200
    journey = gen_res.json()
    journey_id = journey["id"]
    vocab_id = journey["phases"][0]["steps"][0]["vocabularies"][0]["id"]
    vocab_word = journey["phases"][0]["steps"][0]["vocabularies"][0]["word"]

    save_res = await client.post(f"/api/v1/journeys/vocab/{vocab_id}/flashcard")
    assert save_res.status_code == 200
    card = save_res.json()
    card_id = card["id"]
    assert card["snapshot_word"] == vocab_word
    assert card["origin_language_code"] == "id"
    assert card["target_language_code"] == "de"

    # Flashcard appears under id->de scope BEFORE journey deletion
    list_before = await client.get(
        "/api/v1/flashcards?origin_language_code=id&target_language_code=de"
    )
    assert list_before.status_code == 200
    assert any(c["id"] == card_id for c in list_before.json())

    # Delete the journey
    del_res = await client.delete(f"/api/v1/journeys/{journey_id}")
    assert del_res.status_code == 204

    # Flashcard MUST survive with snapshot_word and remain visible under id->de
    list_after = await client.get(
        f"/api/v1/flashcards?origin_language_code=id&target_language_code=de&search={vocab_word}"
    )
    assert list_after.status_code == 200
    cards_after = list_after.json()
    survived = next((c for c in cards_after if c["id"] == card_id), None)
    assert survived is not None
    assert survived["journey_vocabulary_id"] is None
    assert survived["snapshot_word"] == vocab_word
    assert survived["snapshot_translation"]


@pytest.mark.asyncio
async def test_validation_dedup_404_and_body_cap(client):
    """Quiz duplicate submissions cannot exceed 100%, unseeded language pairs return 404, missing words return 404, and >256KB body returns 413."""
    # Unseeded language pair must not auto-insert unknown languages
    bad_pair = await client.post(
        "/api/v1/languages/pairs",
        json={"origin_language_code": "xx", "target_language_code": "yy"},
    )
    assert bad_pair.status_code == 404

    # Missing word/vocab flashcard returns 404 cleanly
    missing_word_card = await client.post("/api/v1/words/999999/flashcard")
    assert missing_word_card.status_code == 404
    missing_fc = await client.post("/api/v1/flashcards", json={"vocabulary_id": 999999})
    assert missing_fc.status_code == 404

    # Quiz deduplication: submitting the same correct question multiple times keeps score <= 100
    stories = (await client.get("/api/v1/stories")).json()
    story = (await client.get(f"/api/v1/stories/{stories[0]['id']}")).json()
    first_q = story["quizzes"][0]
    # Check each option until finding correct_answer
    correct_opt = None
    for opt in first_q["options"]:
        chk = await client.post(
            f"/api/v1/quizzes/{story['id']}/check",
            json={"question_id": first_q["id"], "selected_answer": opt},
        )
        assert chk.status_code == 200
        if chk.json()["is_correct"]:
            correct_opt = opt
            break
    assert correct_opt is not None

    dup_answers = [{"question_id": first_q["id"], "selected_answer": correct_opt}] * 10
    submit_res = await client.post(
        f"/api/v1/quizzes/{story['id']}/submit",
        json={"answers": dup_answers},
    )
    assert submit_res.status_code == 200
    assert submit_res.json()["score_percentage"] <= 100
    assert submit_res.json()["correct_answers"] == 1

    # Oversized POST body rejected with 413
    oversized = await client.post(
        "/api/v1/stories/generate",
        content=b"x" * 300_000,
        headers={"Content-Type": "application/json"},
    )
    assert oversized.status_code == 413
