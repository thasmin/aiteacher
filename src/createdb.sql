CREATE TABLE titles(name text, author text);
CREATE TABLE chapters(titleId integer, num integer, name text, foreign key(titleId) references title(rowid));
CREATE TABLE learningObjectives(chapterId integer, userId integer, name text, description text, foreign key(chapterId) references chapters(rowid));

INSERT INTO titles(name, author) VALUES('Economics', 'McConnell, Brue, and Flynn');
INSERT INTO chapters(titleid, num, name) SELECT rowid, 1, 'Limits, Alternatives, and Choices' FROM titles;
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES(1, 1, 'Understanding Basic Economic Concepts', 'Students will be able to define and explain fundamental economic terms such as scarcity, choice, and opportunity cost.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES(1, 1, 'Microeconomics vs. Macroeconomics', 'Students will differentiate between microeconomics and macroeconomics and understand their relevance in economic analysis.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES(1, 1, 'The Role of Economic Models', 'Students will learn how economic models are constructed and used to analyze economic concepts and real-world scenarios.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES(1, 1, 'The Importance of Marginal Analysis', 'Students will grasp the significance of marginal analysis in decision-making processes within economics.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES(1, 1, 'Understanding Economic Systems', 'Students will explore different economic systems (market, command, and mixed economies) and their implications for resource allocation.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES(1, 1, 'Evaluating Economic Questions', 'Students will develop the ability to formulate and evaluate economic questions and theories critically.');

INSERT INTO titles(name, author) VALUES('Harry Potter and the Sorcerer''s Stone', 'J.K. Rowling');
INSERT INTO chapters(titleid, num, name) SELECT rowid, 1, 'The Boy Who Lived' FROM titles;