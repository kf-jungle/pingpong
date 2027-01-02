"""외부 채팅 수신 큐를 실제 음성 대신 모의 합성 결과로 검증한다."""

from itertools import permutations, product
from queue import Full

import pytest

from receive_queue import ReceiveQueue


def test_reverse_completion_preserves_order_once() -> None:
    """뒤의 합성이 먼저 끝나도 순서를 지키고 중복 결과를 무시한다."""
    queue = ReceiveQueue[None, bytes](2)
    first, second = queue.reserve(None), queue.reserve(None)
    assert queue.complete(second, b"\x02\x00")
    assert not queue.complete(second, b"\x03\x00")
    assert not queue.fail(second)
    assert queue.pop_ready() is None

    assert queue.complete(first, b"\x01\x00")
    assert queue.pop_ready() == b"\x01\x00"
    assert not queue.complete(first, b"\x04\x00")
    assert queue.pop_ready() == b"\x02\x00"
    assert queue.pop_ready() is None


def test_all_completion_orders_and_failure_combinations() -> None:
    """다섯 차례의 모든 완료 순서와 성공·실패 조합에서 성공한 결과만 순서대로 나온다."""
    for order in permutations(range(5)):
        for success in product((False, True), repeat=5):
            queue = ReceiveQueue[None, int](5)
            tickets = [queue.reserve(None) for _ in range(5)]
            output = []
            for i in order:
                if success[i]:
                    assert queue.complete(tickets[i], i)
                else:
                    assert queue.fail(tickets[i])
                while (result := queue.pop_ready()) is not None:
                    output.append(result)
            assert output == [i for i, ok in enumerate(success) if ok], (order, success)


def test_failed_turn_releases_capacity_and_unblocks_next() -> None:
    """대기 한도에 이르면 앞 차례를 보존하고 실패가 확정되면 다음 차례로 진행한다."""
    queue = ReceiveQueue[None, int](2)
    first, second = queue.reserve(None), queue.reserve(None)
    assert queue.complete(second, 2)
    with pytest.raises(Full):
        queue.reserve(None)

    assert queue.fail(first)
    assert not queue.fail(first)
    assert not queue.complete(first, 1)
    assert queue.complete(queue.reserve(None), 3)
    assert queue.pop_ready() == 2
    assert queue.pop_ready() == 3
    assert queue.pop_ready() is None


def test_close_discards_pending_and_ready_results_across_restart() -> None:
    """모드 전환 후에는 이전 예약과 준비된 소리가 새 세션에 섞이지 않는다."""
    old = ReceiveQueue[None, int](2)
    pending, ready = old.reserve(None), old.reserve(None)
    assert old.complete(ready, 2)
    old.close()
    old.close()
    with pytest.raises(RuntimeError):
        old.reserve(None)
    assert not old.complete(pending, 1)
    assert not old.fail(pending)
    assert old.pop_ready() is None

    new = ReceiveQueue[None, int](1)
    current = new.reserve(None)
    assert not new.complete(pending, 1)
    assert not new.fail(pending)
    assert new.complete(current, 3)
    assert new.pop_ready() == 3
    assert new.pop_ready() is None


def test_invalid_capacity_and_missing_result() -> None:
    """None은 성공으로 확정하지 않아 호출자가 실패로 처리할 수 있다."""
    with pytest.raises(ValueError):
        ReceiveQueue(0)
    queue = ReceiveQueue[None, object](1)
    ticket = queue.reserve(None)
    with pytest.raises(ValueError):
        queue.complete(ticket, None)
    assert queue.fail(ticket)
