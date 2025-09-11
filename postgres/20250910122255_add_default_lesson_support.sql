-- Migration: add_default_lesson_support
-- Created at: 2025-09-10T12:22:55.384Z

-- Add default lesson support to learning objectives
-- This allows students to skip chapter assessments and use default content for evaluations

-- Add new column to support default lessons with empty string default
ALTER TABLE learning_objectives
ADD COLUMN default_lesson text NOT NULL DEFAULT '';

