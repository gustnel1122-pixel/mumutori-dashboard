"""Read adjustments in PDF-page coordinates: right and down are positive."""
from math import isfinite


def offsets(job):
    value = job.get('offset', {})
    x, y = value.get('x', 0), value.get('y', 0)
    if any(type(n) not in (int, float) or not isfinite(n) or abs(n) > 3 or n * 2 != round(n * 2)
           for n in (x, y)):
        raise ValueError('인쇄 위치는 0.5mm씩, 양쪽으로 최대 3.0mm까지 맞출 수 있어요.')
    return x, y
