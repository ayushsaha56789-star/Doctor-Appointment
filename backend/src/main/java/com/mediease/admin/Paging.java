package com.mediease.admin;

/** Page numbers count from 0; sizes are kept between 1 and {@link #MAX_SIZE}. */
final class Paging {

    static final int MAX_SIZE = 100;

    private Paging() {
    }

    static int page(int page) {
        return Math.max(page, 0);
    }

    static int size(Integer size, int fallback) {
        return size == null ? fallback : Math.clamp(size, 1, MAX_SIZE);
    }

    static long offset(int page, int size) {
        return (long) page(page) * size;
    }
}
