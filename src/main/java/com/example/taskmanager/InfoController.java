package com.example.taskmanager;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InfoController {

    // "/" now serves the frontend (static/index.html), so the info moved here.
    @GetMapping("/api/info")
    public Map<String, String> info() {
        return Map.of(
                "app", "taskmanager",
                "instance", System.getenv().getOrDefault("WEBSITE_INSTANCE_ID", "local"),
                "javaVersion", System.getProperty("java.version"));
    }
}