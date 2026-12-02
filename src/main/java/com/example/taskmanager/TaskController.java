package com.example.taskmanager;

import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    private final TaskRepository tasks;

    public TaskController(TaskRepository tasks) {
        this.tasks = tasks;
    }

    @GetMapping
    public List<Task> list() {
        return tasks.findAll(Sort.by("id"));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Task> get(@PathVariable Long id) {
        return ResponseEntity.of(tasks.findById(id));
    }

    @PostMapping
    public ResponseEntity<Task> create(@RequestBody TaskRequest body) {
        if (!body.hasTitle()) {
            return ResponseEntity.badRequest().build();
        }
        Task saved = tasks.save(new Task(body.title().trim(), false));
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Task> update(@PathVariable Long id, @RequestBody TaskRequest body) {
        if (!body.hasTitle()) {
            return ResponseEntity.badRequest().build();
        }
        return tasks.findById(id)
                .map(task -> {
                    task.setTitle(body.title().trim());
                    task.setDone(body.isDone());
                    return ResponseEntity.ok(tasks.save(task));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        if (!tasks.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        tasks.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}
