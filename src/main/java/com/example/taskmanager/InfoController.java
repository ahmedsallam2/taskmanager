package com.example.taskmanager;

import java.sql.Connection;
import java.util.Map;

import javax.sql.DataSource;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InfoController {

    private final DataSource dataSource;

    public InfoController(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    // "/" serves the frontend (static/index.html), so the info lives here.
    @GetMapping("/api/info")
    public Map<String, String> info() {
        return Map.of(
                "app", "taskmanager",
                "instance", System.getenv().getOrDefault("WEBSITE_INSTANCE_ID", "local"),
                "javaVersion", System.getProperty("java.version"),
                "database", databaseName());
    }

    // Shows which database the app is connected to: "H2" locally, "Microsoft SQL Server" on Azure.
    private String databaseName() {
        try (Connection connection = dataSource.getConnection()) {
            return connection.getMetaData().getDatabaseProductName();
        } catch (Exception e) {
            return "unavailable";
        }
    }
}
