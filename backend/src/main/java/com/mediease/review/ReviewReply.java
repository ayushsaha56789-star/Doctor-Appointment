package com.mediease.review;

import java.time.LocalDate;

/** The doctor's public reply to a review, dated the day it was last written. */
public record ReviewReply(String text, LocalDate date) {
}
