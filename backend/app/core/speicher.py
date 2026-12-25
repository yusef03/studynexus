"""Gemeinsamer Redis-Zugang für alles Kurzlebige: Sperren, Codes, Zähler."""
import redis

from app.config import settings

redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)
