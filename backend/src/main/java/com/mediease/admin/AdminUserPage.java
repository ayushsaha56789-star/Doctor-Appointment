package com.mediease.admin;

import java.util.List;

/**
 * A page of accounts, newest first.
 *
 * @param roles how many accounts there are of each role, whatever the filters (the role chips)
 */
public record AdminUserPage(List<AdminUser> items, int page, int size, int total, Roles roles) {

    public record Roles(int all, int patient, int doctor, int admin) {
    }
}
