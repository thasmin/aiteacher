CREATE TABLE titles(name text, author text);
CREATE TABLE chapters(titleId integer, num integer, name text, foreign key(titleId) references title(rowid));
CREATE TABLE learningObjectives(chapterId integer, userId integer, name text, description text, foreign key(chapterId) references chapters(rowid));
CREATE TABLE questions(loId integer, userId integer, text text, foreign key(loId) references learningObjectives(rowid));

INSERT INTO titles(name, author) VALUES('Economics', 'McConnell, Brue, and Flynn');
INSERT INTO chapters(titleid, num, name) SELECT rowid, 1, 'Limits, Alternatives, and Choices' FROM titles;
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES
  (1, 1, 'Understanding Basic Economic Concepts', 'Students will be able to define and explain fundamental economic terms such as scarcity, choice, and opportunity cost.'),
  (1, 1, 'Microeconomics vs. Macroeconomics', 'Students will differentiate between microeconomics and macroeconomics and understand their relevance in economic analysis.'),
  (1, 1, 'The Role of Economic Models', 'Students will learn how economic models are constructed and used to analyze economic concepts and real-world scenarios.'),
  (1, 1, 'The Importance of Marginal Analysis', 'Students will grasp the significance of marginal analysis in decision-making processes within economics.'),
  (1, 1, 'Understanding Economic Systems', 'Students will explore different economic systems (market, command, and mixed economies) and their implications for resource allocation.'),
  (1, 1, 'Evaluating Economic Questions', 'Students will develop the ability to formulate and evaluate economic questions and theories critically.');

INSERT INTO titles(name, author) VALUES('Harry Potter and the Sorcerer''s Stone', 'J.K. Rowling');
INSERT INTO chapters(titleid, num, name) SELECT rowid, 1, 'The Boy Who Lived' FROM titles;
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES
  (2, 1, 'Understanding the Ordinary World', 'Students will analyze the normal life of the Dursleys and how it contrasts with the magical world.'),
  (2, 1, 'Character Introduction', 'Students will identify and describe the main characters introduced in this chapter, including Mr. and Mrs. Dursley, and their views on magic.'),
  (2, 1, 'Theme of Normalcy vs. Magic', 'Students will explore the theme of normalcy and the Dursleys'' fear of anything abnormal or magical.'),
  (2, 1, 'Foreshadowing', 'Students will recognize foreshadowing elements that set the stage for Harry''s significance and the mysterious events happening around Privet Drive.'),
  (2, 1, 'Setting the Tone', 'Students will evaluate how the author establishes the tone of the story and foreshadows the magical events to come through the descriptions of the Dursleys'' day.'),
  (2, 1, 'Plot Development', 'Students will discuss how the introduction of magical elements incrementally builds intrigue and prepares the reader for the fantasy elements of the story.');