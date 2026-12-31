package com.pingpong.api.room;

/** 방 만들기가 받는 범위. 방 초안도 같은 범위 안에서 만든다. */
public final class RoomLimits {
    public static final int MAX_NAME_LENGTH = 26;
    public static final int MIN_CAPACITY = 2;
    public static final int MAX_CAPACITY = 10;

    private RoomLimits() {}
}
