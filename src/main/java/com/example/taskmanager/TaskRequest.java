package com.example.taskmanager;

// The JSON body clients send to create or update a task.
// "done" is optional (Boolean, not boolean), so {"title":"..."} alone is valid.
public record TaskRequest(String title, Boolean done) {

    boolean hasTitle() {
        return title != null && !title.isBlank();
    }

    boolean isDone() {
        return Boolean.TRUE.equals(done);
    }
}
