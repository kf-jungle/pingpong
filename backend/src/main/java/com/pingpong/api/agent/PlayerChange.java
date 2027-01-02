package com.pingpong.api.agent;

/** 명령한 사람의 화면에서 팀원 한 명에게 적용할 변경 */
sealed interface PlayerChange permits VolumeChange, MuteChange, OriginalChange {

    /** 화면에 보내는 명령 이름 */
    String command();
}
