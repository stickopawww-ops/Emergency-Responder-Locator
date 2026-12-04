package com.cebu.emergency;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class EmergencyBackendApplication {
    public static void main(String[] args) {
        SpringApplication.run(EmergencyBackendApplication.class, args);
    }
}
