package com.example.taskmanager;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

// Endpoint for App Service Health check, which calls it on every instance about once a minute.
// If it stops answering with 200, App Service stops sending traffic to that instance and restarts it.
//
// It deliberately does NOT touch the database. The free Azure SQL database pauses when idle and has
// a monthly compute allowance: a health check that queried it every minute would keep it awake all the
// time and use up the free allowance in a few days. This is a liveness check: "is the app process up?"
@RestController
public class HealthController {

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }
}
