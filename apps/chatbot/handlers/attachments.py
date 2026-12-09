"""Fallbacks for media we do not process yet, including voice messages."""


def generate_reply(message):
    kind = message.split(':', 1)[1].split(']', 1)[0]
    return {
        'sticker':'I received your sticker. What would you like help with?',
        'audio': 'I received your voice message, but could not understand it clearly this time. Please send a shorter, clearer voice note, type your message, or choose Talk to team.',
        'video': 'I received your video, but cannot inspect it here. Please describe the issue, or choose Talk to team.',
    }.get(kind, 'This attachment is not supported here. Please type your message, or choose Talk to team.')
