"""외부 채팅 수신 한 세션의 기본 합성 결과를 발화 순서로 꺼낸다."""

from collections import OrderedDict
from queue import Full


class Reservation[J]:
    """세션이나 순번이 바뀌어도 같은 예약을 재사용하지 않도록 객체 자체로 구분한다."""

    __slots__ = ("job",)

    def __init__(self, job: J) -> None:
        self.job = job


class ReceiveQueue[J, T]:
    """한 이벤트 루프에서 사용한다. 합성 기한과 출력 장치의 정리는 호출자가 맡는다."""

    def __init__(self, capacity: int) -> None:
        if capacity < 1:
            raise ValueError("대기 한도는 1 이상이어야 합니다.")
        self._capacity = capacity
        self._entries: OrderedDict[Reservation[J], T | None] = OrderedDict()
        self._closed = False

    def __len__(self) -> int:
        return len(self._entries)

    def first(self) -> Reservation[J]:
        return next(iter(self._entries))

    def drop_oldest_waiting(self) -> None:
        """처리 중인 맨 앞 예약을 보호하고 그 다음 미처리 예약만 폐기한다."""
        entries = iter(self._entries)
        next(entries)
        self.fail(next(entries))

    def reserve(self, job: J) -> Reservation[J]:
        """합성을 시작하기 전에 발화 순서대로 한 자리씩 확보한다."""
        if self._closed:
            raise RuntimeError("종료된 수신 큐입니다.")
        if len(self._entries) >= self._capacity:
            raise Full
        ticket = Reservation(job)
        self._entries[ticket] = None
        return ticket

    def complete(self, ticket: Reservation[J], result: T) -> bool:
        """호출자가 확인한 기본 합성음만 받는다. 중복되거나 늦은 결과는 버린다."""
        if ticket not in self._entries or self._entries[ticket] is not None:
            return False
        if result is None:
            raise ValueError("합성 결과가 없으면 fail로 처리해야 합니다.")
        self._entries[ticket] = result
        return True

    def fail(self, ticket: Reservation[J]) -> bool:
        """실패나 기한 초과 시 원음으로 대체하지 않고 이 차례만 건너뛴다."""
        if ticket not in self._entries or self._entries[ticket] is not None:
            return False
        del self._entries[ticket]
        return True

    def pop_ready(self) -> T | None:
        """첫 차례가 준비된 경우에만 한 건을 넘긴다."""
        if next(iter(self._entries.values()), None) is None:
            return None
        return self._entries.popitem(last=False)[1]

    def close(self) -> None:
        """모드를 바꾸면 예약과 미출력 결과를 모두 버린다. 재시작은 새 큐로 한다."""
        self._closed = True
        self._entries.clear()
