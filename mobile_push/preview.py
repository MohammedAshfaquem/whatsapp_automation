"""Bounded, plain-text notification content; never include media URLs or files."""
import unicodedata


def compact(value, limit):
    text = ''.join(' ' if unicodedata.category(c).startswith('C') else c
                   for c in (value or ''))
    text = ' '.join(text.split())
    return text if len(text) <= limit else text[:limit - 1].rstrip() + '…'


def notification_content(message):
    name = compact(message.conversation.customer.name, 80) or 'WhatsApp contact'
    media = (message.media_type or '').lower()
    labels = {'image': 'Photo', 'video': 'Video', 'audio': 'Voice message',
              'voice': 'Voice message', 'document': 'Document', 'sticker': 'Sticker'}
    if media:
        # Some media message_text values contain internal download references.
        body = labels.get(media, 'Attachment')
    else:
        body = compact(message.message_text, 180) or 'New WhatsApp message'
    return name, body
