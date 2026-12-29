---
title: 개발 가이드
---
<div class="eyebrow">PINGPONG　/　ENGINEERING　　·　　MAIN　bb54348</div>

# 한마디가 팀원에게 들리기까지

[**실시간 통역 지도 ①~⑫**](../architecture/voice-flow.md)　·　[기능으로 찾기](../features/README.md)　·　[입출력과 책임](../agreements/README.md)

아래는 한국어 지시가 영어 음성으로 들리는 과정입니다. [단계별 표](../architecture/voice-flow.md)에서 담당자와 구현 위치를 확인할 수 있습니다.

```mermaid
flowchart LR
  A["지호 · 수집<br/>LiveKit → VAD"]:::j -->|발화 ID| B["상철 · 인식<br/>STT → 번역"]:::s
  B -->|번역문| C["영민 · 합성 요청<br/>청자별 재생 큐"]:::y
  M["소희 · 목소리<br/>모델과 복제 권한"]:::h -->|목소리 ID| C
  C -->|통역음| D["지호 · 전달<br/>LiveKit → 청자"]:::j
```

<div class="quick">

[<small>01　입장</small>초대와 인증 →](entry.md)
[<small>02　통역</small>말끝과 취소 →](speech.md)
[<small>03　복제</small>권한과 기본음 →](voice.md)
[<small>04　교정</small>용어집 반영 →](terms.md)
[<small>05　복구</small>원음과 재접속 →](recovery.md)

</div>

[설계와 코드 대조 근거](../COLLABORATION.md) · [협업 절차](process.md) · [시스템 구성](architecture.md)
