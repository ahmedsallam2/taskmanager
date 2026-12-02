package com.example.taskmanager;

import org.springframework.data.jpa.repository.JpaRepository;

// Spring generates the SQL for save, find, and delete from this interface.
public interface TaskRepository extends JpaRepository<Task, Long> {
}
