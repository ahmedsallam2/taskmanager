package com.example.taskmanager;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.hibernate.autoconfigure.HibernatePropertiesCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

// Lets the app start even when the database cannot be reached.
//
// By default Hibernate connects to the database at startup twice: to find out which kind of database
// it is (its "dialect"), and to create or update the tables. If the database is down, the whole app
// fails to start and App Service answers 503. That turned a paused database into a full site outage.
//
// Here nothing connects at startup:
// - The dialect is picked from the database URL: SQL Server on Azure, H2 otherwise.
// - Azure SQL: the schema is not touched at startup ("none"). The tasks table already exists; on a
//   new database it is created once with the SQL in docs/09-monitoring.md, like a migration script.
// - H2 (local runs and tests): an empty in-memory database, so the table is created on startup.
//
// The app starts, /health answers, and only requests that need the database fail until it is back.
@Configuration
public class DatabaseStartupConfig {

    @Bean
    HibernatePropertiesCustomizer startWithoutConnecting(
            @Value("${spring.datasource.url:}") String url) {
        boolean azureSql = url.startsWith("jdbc:sqlserver:");
        return properties -> {
            properties.put("hibernate.boot.allow_jdbc_metadata_access", "false");
            properties.put("hibernate.dialect", azureSql
                    ? "org.hibernate.dialect.SQLServerDialect"
                    : "org.hibernate.dialect.H2Dialect");
            properties.put("hibernate.hbm2ddl.auto", azureSql ? "none" : "create-drop");
        };
    }
}
