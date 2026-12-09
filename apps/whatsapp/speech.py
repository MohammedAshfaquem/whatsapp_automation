"""Verbatim Gemini speech and bounded WhatsApp-compatible Opus encoding."""
import base64
import io
import json
import re
import subprocess
import wave
import httpx
from django.conf import settings

MAX_WAV_BYTES = 12 * 1024 * 1024
MAX_RESPONSE_BYTES = 16 * 1024 * 1024


def spoken_text(payload):
    text = str(payload.get('text') or '').strip()
    text = re.sub(r'Open the form below, or type the details here\..*?time\.',
                  'Please tell me the booking details here.',text,flags=re.S)
    titles = [str(option.get('title') or '').strip() for option in (payload.get('options') or [])]
    titles = [title for title in titles if title]
    if titles:
        text += ' Your choices are: ' + '; '.join(titles) + '. Tell me which option you prefer.'
    text = re.sub(r'<[^>]*>','',text)
    text = re.sub(r'[*_`#]','',text).strip()
    if not text or len(text) > 3000:
        raise ValueError('Reply is not suitable for speech')
    return text


def encode_opus(wav_bytes):
    if not wav_bytes or len(wav_bytes) > MAX_WAV_BYTES:
        raise ValueError('Invalid speech size')
    with wave.open(io.BytesIO(wav_bytes),'rb') as audio:
        if (audio.getnchannels() not in (1,2) or audio.getsampwidth()!=2
                or not 8000 <= audio.getframerate() <= 48000
                or not 0 < audio.getnframes()/audio.getframerate() <= 180):
            raise ValueError('Invalid speech format or duration')
    result = subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin',
        '-f','wav','-i','pipe:0','-ac','1','-ar','24000','-c:a','libopus','-b:a','32k',
        '-f','ogg','pipe:1'],input=wav_bytes,capture_output=True,timeout=20,check=True)
    data = result.stdout
    if not data.startswith(b'OggS') or b'OpusHead' not in data[:256] or len(data)>2*1024*1024:
        raise ValueError('Invalid encoded speech')
    return data


def synthesize(payload):
    key = getattr(settings,'GEMINI_API_KEY','').strip()
    if not key:
        raise ValueError('Speech provider is unavailable')
    request = {'model':settings.GEMINI_TTS_MODEL,'input':[{'type':'user_input','content':[{
        'type':'text','text':spoken_text(payload),'annotations':[{'type':'speech_metadata',
        'style':'Warm, relaxed, conversational delivery with natural phrasing and gentle pauses, as in a friendly one-to-one chat. Use clear Indian English for English sentences. Pronounce Manglish as fluent colloquial Kerala Malayalam with natural English code-switching, not letter-by-letter or with an English accent on Malayalam words. Avoid a formal announcer tone. Read only the supplied words, without adding facts or commentary.'}]}]}],
        'response_format':{'type':'audio'},'generation_config':{'speech_config':[{'voice':'Kore'}]}}
    with httpx.Client(timeout=httpx.Timeout(60,connect=10),follow_redirects=False) as client:
        with client.stream('POST','https://generativelanguage.googleapis.com/v1beta/interactions',
            headers={'x-goog-api-key':key},json=request) as response:
            response.raise_for_status()
            raw = bytearray()
            for chunk in response.iter_bytes():
                if len(raw)+len(chunk)>MAX_RESPONSE_BYTES:
                    raise ValueError('Speech response exceeded size limit')
                raw.extend(chunk)
    result = json.loads(raw)
    parts = [content for step in result.get('steps',[]) if step.get('type')=='model_output'
             for content in step.get('content',[]) if content.get('type')=='audio']
    if not parts or not isinstance(parts[-1].get('data'),str):
        raise ValueError('Speech provider returned no audio')
    return encode_opus(base64.b64decode(parts[-1]['data'],validate=True))
