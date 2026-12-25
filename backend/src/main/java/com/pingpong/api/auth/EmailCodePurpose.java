package com.pingpong.api.auth;

import com.fasterxml.jackson.annotation.JsonProperty;

enum EmailCodePurpose {
    @JsonProperty("signup")
    SIGNUP,

    @JsonProperty("password_reset")
    PASSWORD_RESET
}
