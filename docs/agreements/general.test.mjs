import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 실제 서비스 대신 두 담당자가 공유하는 예시 사이의 연결을 검사한다.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fixture = (name) => JSON.parse(read('../../contracts/' + name + '.json'));

function jsonExamples(markdown) {
  const blocks = markdown.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)\r?\n```/gm);
  return Array.from(blocks, ([, body]) => JSON.parse(body));
}

function examples(file, route) {
  const sections = read('../api/p0/' + file + '.md').split(/^### /m);
  const section = sections.find((s) => s.split('\n', 1)[0].trim() === route);
  assert.ok(section, file + '에서 찾을 수 없는 API: ' + route);
  return jsonExamples(section);
}

const rooms = (route) => examples('room-friend-dm-file', route);
const calls = (route) => examples('auth-profile-call', route);
const messages = (method) => examples('consent-voice-message', method + ' /channels/{channel_id}/messages');
const channels = (route) => examples('glossary-server-translation', route);

function event(type, name) {
  const frames = jsonExamples(read('../api/websocket.md')).flat();
  const frame = frames.find((f) => f.type === type && (!name || f.data.name === name));
  assert.ok(frame, '찾을 수 없는 소켓 예시: ' + type);
  return frame.data;
}

test('01 생성과 초대 입장은 선택 동의를 거절할 수 있고 별개 요청 ID를 쓴다', () => {
  const create = fixture('room/create-retry.request');
  const join = fixture('room/invite-join-retry.request');
  for (const request of [create, join]) {
    assert.equal(request.notice_version, 'room-entry-v1');
    assert.equal(request.terms_accepted, true);
    assert.deepEqual(request.consents, { ai_processing: true, voice_sample: false, transcript: false });
    assert.ok(request.speak_lang && request.listen_lang && request.request_id);
  }
  assert.notEqual(create.request_id, join.request_id);
});

test('02·07 이동 확인부터 새 통화 연결까지 최신 참여자와 버전을 이어 쓴다', () => {
  const current = fixture('room/current.response');
  const resume = fixture('room/resume.request');
  const next = fixture('room/resume.response');
  const connect = fixture('room/call-state.request');
  const result = fixture('room/call-state.response');
  assert.equal(current.state, 'confirm_transfer');
  assert.equal(resume.confirm_transfer, true);
  assert.ok(current.participant_id && current.room_id);
  for (const state of [current, next, result]) assert.ok(Number.isInteger(state.session_version));
  assert.equal(resume.expected_participant_id, current.participant_id);
  assert.equal(resume.expected_session_version, current.session_version);
  assert.equal(next.room_id, current.room_id);
  assert.equal(next.participant_id, current.participant_id);
  assert.ok(next.session_version > current.session_version);
  assert.equal(connect.expected_session_version, next.session_version);
  assert.equal(connect.target, next.resume_target);
  assert.ok(connect.participant_sid);
  assert.equal(result.target, connect.target);
  assert.ok(result.session_version > connect.expected_session_version);
});

test('03·16 복제 사용 응답은 동의한 준비 완료 샘플을 가리키며 삭제도 같은 ID를 쓴다', () => {
  const request = fixture('voice/bind.request');
  const result = fixture('voice/bind.response');
  assert.ok(request.voice_sample_id);
  assert.equal(result.voice_sample_id, request.voice_sample_id);
  assert.equal(request.voice_clone_on, true);
  assert.equal(result.voice_clone_on, request.voice_clone_on);
  assert.equal(result.state, 'ready');
  assert.equal(result.voice_sample_consent, true);
  assert.equal(result.ai_processing_consent, true);
  assert.equal(fixture('voice/deleted.event').data.voice_sample_id, result.voice_sample_id);
});

test('04·08 DM의 두 참여자가 같은 통화방에 각각 입장한다', () => {
  const [request, dm] = rooms('POST /dms');
  const [, caller] = calls('POST /dms/{channel_id}/call');
  const [, receiver] = calls('POST /calls/{room_id}/accept');
  const incoming = event('call.incoming');
  assert.equal(dm.type, 'direct');
  assert.ok(dm.channel_id);
  assert.deepEqual(
    dm.members.map((m) => m.user_id).sort(),
    [incoming.from_user.user_id, ...request.user_ids].sort()
  );
  assert.ok(caller.room_id && caller.participant_id && receiver.participant_id);
  assert.equal(incoming.room_id, caller.room_id);
  assert.equal(receiver.room_id, incoming.room_id);
  assert.notEqual(receiver.participant_id, caller.participant_id);
});

test('05·09 일반 파일 발급과 다운로드의 식별자·이미지 정보가 일치한다', () => {
  const [request, issued] = rooms('POST /files');
  const [file] = rooms('GET /files/{file_id}');
  assert.ok(issued.file_id && issued.upload_url);
  assert.equal(file.file_id, issued.file_id);
  assert.match(file.content_type, /^image\//);
  for (const key of ['file_name', 'content_type', 'size_bytes']) {
    assert.equal(file[key], request[key]);
  }
  assert.equal(file.status, 'ready');
  assert.ok(file.download_url);
  const [nicknameOnly] = calls('PATCH /me');
  assert.ok(nicknameOnly.nickname);
  assert.equal(Object.hasOwn(nicknameOnly, 'avatar_file_id'), false);
});

test('06·15 방 참여 결과를 방 소켓에서 인증하고 같은 참여자로 조회한다', () => {
  const participant = fixture('room/participant');
  const tokens = fixture('room/tokens');
  const entry = fixture('room.entry.response');
  const auth = fixture('websocket/auth.request');
  const detail = fixture('room/detail.response');
  assert.ok(participant.room_id && participant.participant_id);
  assert.deepEqual(entry, { ...participant, ...tokens });
  assert.ok(tokens.room_token && tokens.livekit_token);
  assert.notEqual(tokens.room_token, tokens.livekit_token);
  assert.deepEqual(auth, { type: 'auth', data: { room_token: entry.room_token } });
  assert.deepEqual(fixture('websocket/auth.ok'), { type: 'auth.ok', data: participant });
  assert.equal(detail.my_participant_id, entry.participant_id);
  assert.ok(detail.participants.some((p) => p.participant_id === entry.participant_id));
});

test('15 방 토큰 무효와 다른 방 접근 거부는 서로 다른 오류다', () => {
  const invalid = fixture('websocket/auth.error.invalid');
  const forbidden = fixture('websocket/auth.error.forbidden');
  assert.equal(invalid.data.code, fixture('error.room_token_invalid').code);
  assert.equal(invalid.data.code, 'ROOM_TOKEN_INVALID');
  assert.equal(forbidden.data.code, 'FORBIDDEN');
});

test('10 제재 전달 예시는 서버와 두 사용자를 구별하고 원문·토큰을 포함하지 않는다', () => {
  const [server] = channels('GET /servers/{server_id}');
  const applied = fixture('examples/moderation.applied');
  assert.deepEqual(Object.keys(applied).sort(), [
    'action',
    'action_id',
    'actor_user_id',
    'applied_at',
    'server_id',
    'target_user_id',
  ]);
  assert.ok(applied.action_id && ['ban', 'unban'].includes(applied.action));
  assert.equal(applied.server_id, server.server.server_id);
  assert.equal(applied.actor_user_id, server.server.owner_user_id);
  assert.notEqual(applied.actor_user_id, applied.target_user_id);
  assert.ok(server.members.some((m) => m.user_id === applied.target_user_id));
  assert.match(applied.applied_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
});

test('11·18 앞자리 0이 있는 초대 코드를 보존하고 방 전체 변경 알림에 싣지 않는다', () => {
  const [issued] = rooms('POST /rooms/{room_id}/invite-code');
  assert.match(issued.room_code, /^0\d{5}$/);
  assert.match(fixture('room/detail.response').invite.room_code, /^\d{6}$/);
  const update = fixture('websocket/room.updated').data;
  assert.doesNotMatch(JSON.stringify(update), /"(invite|invite_url|room_code)":/);
});

test('12 채널 전송 응답과 목록의 같은 메시지를 하나로 합칠 수 있다', () => {
  const [server] = channels('GET /servers/{server_id}');
  const [request, created] = messages('POST');
  const [list] = messages('GET');
  assert.ok(request.client_message_id && created.message_id);
  assert.ok(server.channels.some((c) => c.type === 'text' && c.channel_id === created.channel_id));
  assert.ok(request.text && Array.isArray(request.file_ids));
  assert.equal(created.text, request.text);
  const matches = list.items.filter((m) => m.message_id === created.message_id);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].channel_id, created.channel_id);
});

test('13 부분 실패한 번역도 모든 요청 ID를 순서대로 반환하고 실패 본문은 null이다', () => {
  const [request, response] = channels('POST /channels/{channel_id}/translations');
  const [, message] = messages('POST');
  assert.ok(request.lang && request.message_ids.includes(message.message_id));
  assert.deepEqual(
    response.items.map((item) => item.message_id),
    request.message_ids
  );
  assert.ok(response.items.some((item) => item.status === 'ok' && item.text));
  assert.ok(response.items.some((item) => item.status === 'failed'));
  for (const item of response.items) {
    if (item.status === 'failed') assert.equal(item.text, null);
  }
});

test('14 승인과 실행의 요청·결과 ID가 맞고 방 알림에는 개인 명령이 없다', () => {
  const approval = event('agent.confirm_request').command_id;
  const command = event('client.command', 'set_volume').command_id;
  assert.ok(approval && command);
  assert.equal(event('agent.confirm').command_id, approval);
  assert.equal(event('agent.reply').command_id, approval);
  assert.equal(event('client.command_result').command_id, command);
  assert.deepEqual(Object.keys(fixture('websocket/glossary.updated').data).sort(), ['action', 'term']);
});

test('17 음성 인원 알림은 음성 채널을 가리키고 입장은 방 토큰을 돌려준다', () => {
  const [server] = channels('GET /servers/{server_id}');
  const voice = event('voice.updated');
  assert.ok(server.channels.some((c) => c.type === 'voice' && c.channel_id === voice.channel_id));
  const [, entry] = channels('POST /channels/{channel_id}/join');
  for (const key of Object.keys(fixture('room.entry.response'))) assert.ok(entry[key], key);
});

test('18·19 방이 가리키는 용어집에서 화자 언어와 번역 요청의 용어를 찾을 수 있다', () => {
  const state = fixture('redis/state');
  const glossary = fixture('redis/glossary');
  const request = fixture('stages/translation.request');
  assert.ok(Number.isInteger(state.glossary_version));
  assert.equal(state.glossary_version, glossary.glossary_version);
  const speaker = state.participants.find((p) => p.participant_id === request.participant_id);
  assert.ok(speaker && speaker.speak_lang);
  assert.equal(speaker.speak_lang, request.source_lang);
  assert.ok(request.terms.length);
  for (const term of request.terms) {
    const saved = glossary.terms.find((t) => t.term_id === term.term_id);
    assert.ok(saved, term.term_id);
    assert.equal(saved.source_lang, request.source_lang);
    assert.ok(saved.translations[request.target_lang]);
    assert.equal(term.translations[request.target_lang], saved.translations[request.target_lang]);
  }
});
