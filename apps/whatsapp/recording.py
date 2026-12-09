"""Convert browser recordings to normalized MP3 for reliable human audio delivery."""
import json
import subprocess
import tempfile
from pathlib import Path


def transcode_recording(data, mime):
    formats = {'audio/webm':'matroska','audio/mp4':'mov','audio/ogg':'ogg'}
    if mime not in formats or not data or len(data)>16*1024*1024:
        raise ValueError('Record a supported audio clip of 16 MB or smaller.')
    try:
        result = subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin',
            '-protocol_whitelist','pipe','-f',formats[mime],'-i','pipe:0','-t','181',
            '-map','0:a:0','-map_metadata','-1','-af','asetpts=N/SR/TB',
            '-vn','-ac','1','-ar','44100','-c:a','libmp3lame','-b:a','64k',
            '-write_xing','0','-f','mp3','pipe:1'],
            input=data,capture_output=True,check=True,timeout=20)
        encoded = result.stdout
        if len(encoded)>2*1024*1024 or not (encoded.startswith(b'ID3') or (len(encoded)>1 and encoded[0]==255 and encoded[1]&224==224)):
            raise ValueError('Recording could not be decoded.')
        with tempfile.TemporaryDirectory(prefix='wapp-recording-') as directory:
            path = Path(directory)/'voice.mp3'
            path.write_bytes(encoded)
            info = subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','json',str(path)],
                capture_output=True,check=True,timeout=10)
            duration = float(json.loads(info.stdout)['format']['duration'])
            if not 0 < duration <= 180:
                raise ValueError('Voice recordings must be three minutes or shorter.')
        return encoded
    except (subprocess.SubprocessError,OSError,KeyError,TypeError,json.JSONDecodeError) as error:
        raise ValueError('Could not process this recording. Please record again or attach an audio file.') from error


def repair_rejected_recording(delivery, conversation):
    """Prepare a compatible derivative only after an explicit, authorized Retry."""
    payload=delivery.payload or {}
    media=payload.get('media') or {}
    if (payload.get('sender_type')!='HUMAN' or media.get('mime_type')!='audio/ogg'
            or media.get('filename')!='voice-recording.ogg' or '131053' not in delivery.last_error):
        return
    from django.core.files.storage import default_storage
    from django.core.files.base import ContentFile
    prefix=f'inbox_media/{delivery.tenant_id}/{conversation.pk}/'
    original_key=media.get('storage_key','')
    if not original_key.startswith(prefix):
        raise ValueError('Recording origin could not be verified.')
    with default_storage.open(original_key,'rb') as source:
        encoded=transcode_recording(source.read(16*1024*1024+1),'audio/ogg')
    key=default_storage.save(prefix+'retry/voice-recording.mp3',ContentFile(encoded))
    payload['recording_original_media']=dict(media)
    payload['media']={k:v for k,v in media.items() if k not in ('meta_media_id','link')}
    payload['media'].update(storage_key=key,mime_type='audio/mpeg',filename='voice-recording.mp3')
    delivery.payload=payload
