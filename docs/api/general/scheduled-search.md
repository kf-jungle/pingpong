# 예약 메시지와 조건별 검색 · PP-113

회원 세션으로 `/api/v1` 아래의 경로를 호출한다. [기존 메시지 계약](chat.md#p12)과 같은 읽기·쓰기 권한을 적용한다. 개인·그룹 DM도 `channel_id`를 사용한다. [구현과 검증 이력](../../../frontend/src/features/chat/PP-113-design.md)

## 예약 등록·변경·취소

| ID | 메서드와 경로 | 성공 |
|---|---|---|
| R092 | POST `/channels/{channel_id}/scheduled-messages` | 200 [예약 한 건](../../../contracts/examples/scheduled-message.response.json) |
| R093 | GET `/me/scheduled-messages` | 200 내 예약을 `items` 배열로 반환. 대기 중인 글부터 시각순 |
| R150 | PATCH `/me/scheduled-messages/{scheduled_id}` | 200 변경한 예약 한 건 |
| R094 | DELETE `/me/scheduled-messages/{scheduled_id}` | 204 취소됨 |

[등록 예시](../../../contracts/examples/scheduled-message.request.json)의 `request_id`는 발신자별 UUID다. 응답을 놓치면 같은 값으로 다시 보낸다. 같은 예약이 남아 있을 때 내용·시각·대상이 다르면 422다. `send_at`은 미래 30일 이내의 UTC ISO 8601 시각이다. 본문은 최대 4,000 UTF-16 단위다. `text`에 공백 이외의 글자가 있거나 `file_ids`가 하나 이상 있어야 한다. 수정 시 현재 `revision`과 전체 내용 및 시각을 보낸다. 대화를 변경할 수 없다. 실패한 예약도 수정하여 다시 예약할 수 있다.

- `pending`은 대기, `failed`는 실패다. 발송과 취소가 끝난 예약은 목록에서 제외한다. `destination`은 목록에서 볼 수 있는 대화 이름이며 다른 응답 또는 접근 불가 시 null이다.
- 본인 확인 실패·이미 처리한 예약은 404, 전송 권한이 없으면 403, 잘못된 내용·시각·버전·첨부는 422, 계정당 대기 50건을 초과하면 429다. 실패 시 예약·일반 전송의 성공 표시를 하지 않는다.
- 내장 GIF `gif_bounce`와 스티커 `sticker_nice`는 파일 선택 없이 쓸 수 있다. 그 외 [일반 첨부](chat.md#p05)는 등록 및 실제 발송 시 PP-51의 [파일 검사](../../../backend/src/main/java/com/pingpong/api/file/ReadyChatFile.java)가 소유권과 대상, 준비 상태를 확인해야 한다. 한 건이라도 허용되지 않으면 해당 글 전체를 거절한다. 중복 없는 최대 10개의 ID를 허용한다. 서명 주소는 보관하지 않는다.
- 예약 발송용 클라이언트 ID의 `schedule:` 접두사는 서버 전용이다. 예약 시점에는 메시지 순번을 발급하지 않는다. 실제 저장 후 기존 생성 이벤트만 한 번 발행한다. 연결을 잃으면 R079로 누락을 복구한다.

## R091 GET `/messages/search`

[검색 응답](../../../contracts/examples/message-search.response.json)에는 읽을 수 있는 `channels`, 최신순 `items`, 다음 페이지 유무 `more`가 있다. 원문의 `message_id`와 `channel_seq`로 R079에서 주변 메시지를 다시 읽는다.

| 파라미터 | 의미 |
|---|---|
| `server` | 현재 서버 전체의 읽을 수 있는 문자·공지 채널. 생략하면 보이는 개인·그룹 DM |
| `channel` | 한 대화로 좁힌다. 단독 지정 시 그 대화의 소속을 확인한다 |
| `q` | 최대 200자의 원문·번역문 부분 일치. 영문 대소문자를 무시하고 와일드카드와 초성은 해석하지 않는다 |
| `author` | 작성자 ID 또는 닉네임, 닉네임#태그 일치 |
| `from`, `until` | 실제 발송 시각 기준, 시작 포함·끝 제외. 현지 마지막 날짜의 다음 날 자정을 UTC로 환산한다 |
| `before`, `before_id` | 앞 페이지 마지막 글의 `created_at`, `message_id`를 함께 전달한다. 페이지당 30건 |

필터는 모두 만족해야 한다. 서버 또는 DM 범위 외에 조건이 없으면 대화 목록만 돌려준다. 읽기 불가 대화를 직접 지정하면 403이다. 날짜 역전·잘못된 커서 쌍은 422다. 검색은 삭제되지 않은 사용자 메시지만 대상으로 한다. 번역문이 여러 개 일치해도 한 건만 표시한다.

[PP-62 번역](chat.md#p13) 성공 시 번역 전 원문의 버전(수정 시각 또는 최초 작성 시각)과 대상 언어, 결과를 [TranslationSearchIndex.index](../../../backend/src/main/java/com/pingpong/api/translation/TranslationSearchIndex.java)에 전달한다. 이전 버전의 늦은 응답은 무시한다. 검색이 새 번역 요청을 만들지 않는다. 번역이 없거나 실패해도 원문은 검색한다.
