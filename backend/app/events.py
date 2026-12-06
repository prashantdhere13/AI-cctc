import asyncio
import threading

_lock = threading.Lock()
_loop = None
_subscribers = set()


def bind_loop(loop):
    global _loop
    _loop = loop


def subscribe():
    queue = asyncio.Queue()
    with _lock:
        _subscribers.add(queue)
    return queue


def unsubscribe(queue):
    with _lock:
        _subscribers.discard(queue)


def publish(payload):
    loop = _loop
    if loop is None or loop.is_closed():
        return

    def _deliver():
        with _lock:
            targets = list(_subscribers)
        for queue in targets:
            queue.put_nowait(payload)

    loop.call_soon_threadsafe(_deliver)
