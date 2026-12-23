package com.mediease;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/** Entry point of the MediEase REST API. */
@SpringBootApplication
@ConfigurationPropertiesScan
public class MediEaseBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(MediEaseBackendApplication.class, args);
    }
}
