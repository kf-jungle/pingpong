import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkFields } from './field-tables.mjs';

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
  checkFields('room.join+room.first+room.create', create);
  checkFields('room.join+room.first', join);
  const [, created] = rooms('POST /rooms');
  checkFields('room.joined+room.created', created);
  checkFields('room.joined-event', fixture('websocket/participant.joined').data);
  for (const request of [create, join]) {
    assert.equal(Object.hasOwn(request, 'voice_sample_id'), false);
    assert.equal(request.notice_version, 'room-entry-v6');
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
  checkFields('room.current', current);
  checkFields('room.resume', resume);
  checkFields('room.joined+room.resumed', next);
  checkFields('room.call', connect);
  checkFields('room.call-result', result);
  const [left] = calls('POST /webhooks/livekit');
  checkFields('room.webhook', left);
  assert.equal(left.room.name, current.room_id);
  assert.equal(left.participant.identity, current.participant_id);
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
  checkFields('commands.selection', request);
  checkFields('commands.selected', result);
  const [settings, current] = calls('PATCH /rooms/{room_id}/participants/me/settings');
  checkFields('commands.patch', settings);
  checkFields('commands.settings', current);
  assert.throws(() => checkFields('commands.patch', { voice_clone_on: true }), /voice_clone_on/);
  checkFields('commands.clone', fixture('websocket/voice_clone.status').data);
  checkFields('commands.interpretation', fixture('websocket/interpretation.status').data);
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
  checkFields('chat.dm-request', request);
  checkFields('chat.dm', dm);
  checkFields('channel.incoming', incoming);
  for (const route of ['POST /dms/{channel_id}/call', 'POST /calls/{room_id}/accept']) {
    const [input, output] = calls(route);
    checkFields('room.join', input);
    checkFields('room.joined', output);
  }
  checkFields('channel.accepted', { room_id: caller.room_id });
  checkFields('channel.ended', { room_id: caller.room_id, reason: 'declined' });
  checkFields('chat.access', {
    user_id: incoming.from_user.user_id,
    channel_id: dm.channel_id,
    action: 'call',
  });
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
  checkFields('chat.upload', request);
  checkFields('chat.issued', issued);
  checkFields('chat.file-detail', file);
  assert.deepEqual(issued, fixture('examples/file-issued'));
  assert.deepEqual(file, fixture('examples/file-ready'));
  assert.ok(issued.file_id && issued.upload_url);
  assert.equal(file.file_id, issued.file_id);
  assert.match(file.content_type, /^image\//);
  for (const key of ['file_name', 'content_type', 'size_bytes']) {
    assert.equal(file[key], request[key]);
  }
  assert.equal(file.status, 'ready');
  assert.ok(file.download_url);
  const [nicknameOnly, profile] = calls('PATCH /me');
  checkFields('chat.user', profile);
  checkFields('chat.profile', nicknameOnly);
  checkFields('chat.profile', { avatar_file_id: file.file_id });
  checkFields('chat.profile', { avatar_file_id: null });
  assert.ok(nicknameOnly.nickname);
  assert.equal(Object.hasOwn(nicknameOnly, 'avatar_file_id'), false);
});

test('06·15 방 참여 결과를 방 소켓에서 인증하고 같은 참여자로 조회한다', () => {
  const participant = fixture('room/participant');
  const tokens = fixture('room/tokens');
  const entry = fixture('room.entry.response');
  const auth = fixture('websocket/auth.request');
  const detail = fixture('room/detail.response');
  checkFields('room.joined', entry);
  checkFields('room.detail', detail);
  checkFields('README.frame', auth);
  checkFields('room.auth', auth.data);
  checkFields('room.authenticated', fixture('websocket/auth.ok').data);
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
  checkFields('README.error', invalid.data);
  checkFields('README.error', forbidden.data);
  assert.equal(invalid.data.code, fixture('error.room_token_invalid').code);
  assert.equal(invalid.data.code, 'ROOM_TOKEN_INVALID');
  assert.equal(forbidden.data.code, 'FORBIDDEN');
});

test('10 제재 전달 예시는 서버와 두 사용자를 구별하고 원문·토큰을 포함하지 않는다', () => {
  const [server] = channels('GET /servers/{server_id}');
  const applied = fixture('examples/moderation.applied');
  checkFields('channel.action', applied);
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
  checkFields('commands.code', issued);
  checkFields('commands.code', { room_code: null });
  checkFields('room.invite', { code: issued.room_code });
  checkFields('room.preview', rooms('GET /invites/{code}')[0]);
  assert.match(issued.room_code, /^0\d{5}$/);
  assert.match(fixture('room/detail.response').invite.room_code, /^\d{6}$/);
  const update = fixture('websocket/room.updated').data;
  assert.doesNotMatch(JSON.stringify(update), /"(invite|invite_url|room_code)":/);
});

test('12 채널 전송 응답과 목록의 같은 메시지를 하나로 합칠 수 있다', () => {
  const [server] = channels('GET /servers/{server_id}');
  const [request, created] = messages('POST');
  const [list] = messages('GET');
  checkFields('chat.query', { before: list.next_before, limit: 10 });
  checkFields('chat.page', list);
  checkFields('chat.send', request);
  checkFields('chat.message', created);
  const [edit, updated] = examples(
    'consent-voice-message',
    'PATCH /channels/{channel_id}/messages/{message_id}'
  );
  checkFields('chat.edit', edit);
  checkFields('chat.message', updated);
  checkFields('chat.deleted', { channel_id: created.channel_id, message_id: created.message_id });
  assert.ok(request.client_message_id && created.message_id);
  assert.ok(server.channels.some((c) => c.type === 'text' && c.channel_id === created.channel_id));
  assert.ok(request.text && Array.isArray(request.file_ids));
  assert.equal(created.text, request.text);
  const matches = list.items.filter((m) => m.message_id === created.message_id);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].channel_id, created.channel_id);
});

test('12 DM 일반 글과 초대는 수신 범위를 표시하고 일반 채널은 기존 형식을 유지한다', () => {
  const direct = fixture('websocket/direct-message.created');
  assert.equal(direct.type, 'message.created');
  assert.equal(direct.data.channel_type, 'direct');
  assert.equal(fixture('websocket/room-invite.created').data.channel_type, 'direct');
  assert.equal(fixture('websocket/message.created').data.channel_type, undefined);
  checkFields('chat.message', direct.data.message);
  assert.equal(direct.data.message.room_invite, undefined);
});

test('12 DM 초대는 W12로 전달하며 이벤트에 입장 코드와 요청 키를 넣지 않는다', () => {
  const [request] = rooms('POST /rooms/{room_id}/friend-invites');
  assert.deepEqual(Object.keys(request).sort(), ['request_id', 'user_id']);
  assert.match(request.request_id, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
  const frame = fixture('websocket/room-invite.created');
  assert.equal(frame.type, 'message.created');
  const { message } = frame.data;
  checkFields('chat.message', message);
  assert.equal(message.message_type, 'ROOM_INVITE');
  assert.equal(message.room_invite.status, 'ACTIVE');
  assert.doesNotMatch(JSON.stringify(frame), /"(request_id|invite_code|invite_url|room_token)":/);
});

test('13 부분 실패한 번역도 모든 요청 ID를 순서대로 반환하고 실패 본문은 null이다', () => {
  const [request, response] = channels('POST /channels/{channel_id}/translations');
  const [, message] = messages('POST');
  checkFields('chat.translate', request);
  checkFields('chat.translations', response);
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
  checkFields('commands.confirm-request', event('agent.confirm_request'));
  checkFields('commands.confirm', event('agent.confirm'));
  checkFields('commands.reply', event('agent.reply'));
  checkFields('commands.meaning', event('agent.reply').values);
  const volume = event('client.command', 'set_volume');
  const mute = event('client.command', 'set_muted');
  const original = event('client.command', 'set_original_audio');
  checkFields('commands.command', volume);
  checkFields('commands.volume', volume.args);
  checkFields('commands.command', mute);
  checkFields('commands.mute', mute.args);
  checkFields('commands.command', original);
  checkFields('commands.original', original.args);
  checkFields('commands.result', event('client.command_result'));
  checkFields('commands.levels', event('client.command_result').values);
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
  checkFields('channel.detail', server);
  checkFields('channel.voice', voice);
  checkFields('channel.access', {
    user_id: server.members[0].user_id,
    server_id: server.server.server_id,
    channel_id: voice.channel_id,
    action: 'connect',
  });
  checkFields('channel.decision', { allowed: false });
  assert.ok(server.channels.some((c) => c.type === 'voice' && c.channel_id === voice.channel_id));
  const [request, entry] = channels('POST /channels/{channel_id}/join');
  checkFields('room.join', request);
  checkFields('room.joined', entry);
  for (const key of Object.keys(fixture('room.entry.response'))) assert.ok(entry[key], key);
});

test('18·19 방이 가리키는 용어집에서 화자 언어와 번역 요청의 용어를 찾을 수 있다', () => {
  const state = fixture('redis/state');
  const glossary = fixture('redis/glossary');
  const request = fixture('stages/translation.request');
  const [register, term] = channels('POST /rooms/{room_id}/glossary');
  checkFields('commands.register', register);
  checkFields('commands.term', term);
  checkFields('commands.change', fixture('websocket/glossary.updated').data);
  checkFields('commands.snapshot', state);
  checkFields('commands.glossary', glossary);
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

test('05 파일 서버 없이 첨부 대기·전송·수신을 같은 파일 ID로 검증한다', () => {
  const issued = fixture('examples/file-issued');
  const pending = fixture('examples/file-pending');
  const ready = fixture('examples/file-ready');
  const request = fixture('examples/message-with-file.request');
  const frame = fixture('examples/message.created');
  const [documented] = jsonExamples(read('../api/general/chat.md'));

  // 파일 담당자의 HTTP 응답 대신 같은 파일의 두 상태를 차례로 넣는다.
  function attach(file) {
    checkFields('chat.file-detail', file);
    assert.equal(file.file_id, issued.file_id);
    if (file.status !== 'ready') {
      assert.equal(file.download_url, null);
      assert.equal(file.expires_at, null);
      return null;
    }
    return [file.file_id];
  }

  assert.equal(pending.status, 'pending');
  assert.equal(attach(pending), null);
  assert.deepEqual(attach(ready), request.file_ids);
  checkFields('chat.send', request);
  assert.deepEqual(documented, request);
  checkFields('README.frame', frame);
  assert.equal(frame.type, 'message.created');
  assert.deepEqual(Object.keys(frame.data), ['message']);
  const message = frame.data.message;
  checkFields('chat.message', message);
  assert.equal(message.text, request.text);
  assert.deepEqual(
    message.files.map((f) => f.file_id),
    request.file_ids
  );
  const { download_url, expires_at, ...attachment } = ready;
  assert.deepEqual(message.files, [attachment]);
  assert.throws(() => checkFields('chat.send', { ...request, file_ids: issued.file_id }), /file_ids/);
  assert.throws(() => checkFields('chat.send', { ...request, file_ids: [1] }), /file_ids/);
  assert.throws(() => checkFields('chat.send', { file_ids: [issued.file_id] }), /client_message_id/);
  assert.throws(() => checkFields('chat.file', ready), /download_url|expires_at/);
});

test('03 선택 동의의 false와 키 누락·null·문자열을 구별한다', () => {
  const [input, response] = examples(
    'consent-voice-message',
    'PUT /rooms/{room_id}/participants/me/consents'
  );
  checkFields('room.consents', input);
  checkFields('room.consents', response);
  const { consents } = fixture('room/invite-join.request');
  checkFields('room.consents', consents);
  assert.equal(consents.voice_sample, false);
  const { voice_sample, ...missing } = consents;
  assert.throws(() => checkFields('room.consents', missing), /voice_sample/);
  for (const value of [null, 'false']) {
    assert.throws(() => checkFields('room.consents', { ...missing, voice_sample: value }), /voice_sample/);
  }
});

test('19 개인 명령은 새 요청과 되묻기 답변을 구분하고 같은 명령 ID를 이어 쓴다', () => {
  const section = read('../api/ai-interface.md').split('### `POST /internal/voice-commands`')[1];
  const [request, response] = jsonExamples(section.split(/^## /m)[0]);
  checkFields('commands.internal', request);
  checkFields('commands.answer', response);
  assert.equal(request.command_id, null);
  assert.equal(response.state, 'clarifying');
  assert.ok(response.command_id && response.reply.text);
  const followup = { ...request, event_id: 'e_8', command_id: response.command_id, text: '두 번째 참여자' };
  checkFields('commands.internal', followup);
  assert.notEqual(followup.event_id, request.event_id);
  assert.equal(followup.participant_id, request.participant_id);
  const { command_id, ...missing } = request;
  assert.throws(() => checkFields('commands.internal', missing), /command_id/);
});

test('14·18 웹 용어 변경과 워커 버전 알림을 구분한다', () => {
  const [settings] = jsonExamples(read('../api/ai-interface.md').split('### Pub/Sub `room:{room_id}`')[1]);
  checkFields('commands.notice', settings);
  checkFields('commands.changed', settings.data);
  const deleted = fixture('voice/deleted.event');
  checkFields('commands.notice', deleted);
  checkFields('commands.removed', deleted.data);
  const { participant_id } = fixture('room/participant');
  checkFields('commands.pending', {
    command_id: event('agent.confirm').command_id,
    participant_id,
    reply: null,
  });
  const state = fixture('redis/state');
  const data = { glossary_version: state.glossary_version };
  const web = fixture('websocket/glossary.updated');
  checkFields('commands.notice', { type: web.type, version: state.version, data });
  checkFields('commands.glossary-version', data);
  assert.throws(() => checkFields('commands.change', data), /glossary_version/);
  assert.throws(() => checkFields('commands.glossary-version', web.data), /action/);
});

test('16 내부 이벤트의 수신자 목록은 방 소켓에 보내지 않는다', () => {
  const section = read('../api/ai-interface.md').split('### `POST /internal/ai-events`')[1];
  const [batch] = jsonExamples(section.split('### ')[0]);
  checkFields('commands.batch', batch);
  const clone = batch.events.find((item) => item.type === 'voice_clone.status');
  checkFields('commands.owner+commands.clone', clone.data);
  const status = fixture('websocket/interpretation.status');
  const personal = { participant_ids: [fixture('room/participant').participant_id], ...status.data };
  checkFields('commands.audience+commands.interpretation', personal);
  assert.throws(() => checkFields('commands.interpretation', personal), /participant_ids/);
  assert.throws(() => checkFields('commands.clone', clone.data), /participant_id/);
});
