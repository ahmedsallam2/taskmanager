package com.example.taskmanager;

import java.sql.Connection;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InfoController {

    private final DataSource dataSource;
    private final String release;

    public InfoController(DataSource dataSource, @Value("${app.release}") String release) {
        this.dataSource = dataSource;
        this.release = release;
    }

    // "/" serves the frontend (static/index.html), so the info lives here.
    // When App Service Authentication (Easy Auth) is on, App Service signs the user in before
    // the request reaches the app and adds the signed-in user's name in this header.
    // Locally, or with authentication off, the header is absent and "user" is left out.
    @GetMapping("/api/info")
    public Map<String, String> info(
            @RequestHeader(name = "X-MS-CLIENT-PRINCIPAL-NAME", required = false) String user) {
        Map<String, String> info = new LinkedHashMap<>();
        info.put("app", "taskmanager");
        info.put("release", release);
        info.put("instance", System.getenv().getOrDefault("WEBSITE_INSTANCE_ID", "local"));
        info.put("javaVersion", System.getProperty("java.version"));
        info.put("database", databaseName());
        if (user != null && !user.isBlank()) {
            info.put("user", user);
        }
        return info;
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
