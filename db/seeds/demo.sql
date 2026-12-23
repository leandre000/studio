-- Made-up course content, to try the studio with. Development and the test site only,
-- never production (TDB 4.6). The real content comes from the course leads.
SELECT set_config('app.roles', 'admin', true);

INSERT INTO course_versions (id, course_id, version_no, status, prerequisites, published_at)
SELECT v.id::uuid, c.id, 1, 'published', v.prerequisites::jsonb, now()
  FROM (VALUES
    ('019b0000-0000-7000-8000-000000001101', 'RES 101', '[]'),
    ('019b0000-0000-7000-8000-000000001202', 'RES 202', '["RES 101"]'),
    ('019b0000-0000-7000-8000-000000001606', 'RES 606',
     '["RES 101", "RES 202", "RES 303", "RES 404", "RES 505"]')
  ) AS v (id, code, prerequisites)
  JOIN courses c ON c.code = v.code
ON CONFLICT (course_id, version_no) DO NOTHING;

INSERT INTO modules (id, course_version_id, position, title, word_target, due_at, real_world_lens)
SELECT m.id::uuid, v.id, m.position, m.title, m.word_target,
       date_trunc('day', now()) + m.due_in::interval, m.lens
  FROM (VALUES
    ('019b0000-0000-7000-8000-000000011011', 'RES 101', 1, 'Finding a question', 1500, '14 days', NULL),
    ('019b0000-0000-7000-8000-000000011012', 'RES 101', 2, 'Reading what is known', 2500, '35 days', NULL),
    ('019b0000-0000-7000-8000-000000012021', 'RES 202', 1, 'In the field', 4000, '56 days',
     'Standard Operating Field Protocol, RCIL Fieldwork Manual v4.2, in collaboration with REMA Rwanda'),
    ('019b0000-0000-7000-8000-000000012022', 'RES 202', 2, 'Maps and data sheets', 3000, '77 days', NULL),
    ('019b0000-0000-7000-8000-000000012023', 'RES 202', 3, 'Care and quality', 2000, '98 days', NULL)
  ) AS m (id, code, position, title, word_target, due_in, lens)
  JOIN courses c ON c.code = m.code
  JOIN course_versions v ON v.course_id = c.id AND v.version_no = 1
ON CONFLICT (course_version_id, position) DO NOTHING;

INSERT INTO outcomes (id, module_id, code, title, milestone)
SELECT ('019b0000-0000-7000-8000-0000001' || o.module || right(o.code, 1))::uuid,
       ('019b0000-0000-7000-8000-00000001' || o.module)::uuid, o.code, o.title, o.milestone
  FROM (VALUES
    ('1011', '1.1', 'A question worth asking', 'literature_review'),
    ('1011', '1.2', 'Who needs the answer', 'literature_review'),
    ('1012', '2.1', 'Searching for sources', 'literature_review'),
    ('1012', '2.2', 'Summing up in your own words', 'evidence_synthesis'),
    ('2021', '1.1', 'Choosing the site', 'methodology'),
    ('2021', '1.2', 'Random quadrats', 'methodology'),
    ('2021', '1.3', 'Walking transects', 'methodology'),
    ('2021', '1.4', 'Naming species', 'data_protocols'),
    ('2022', '2.1', 'Plot map', 'data_protocols'),
    ('2022', '2.2', 'Data sheets', 'data_protocols'),
    ('2022', '2.3', 'Sampling error', 'analysis_plan'),
    ('2022', '2.4', 'Field safety', 'data_protocols'),
    ('2023', '3.1', 'Checking your own data', 'analysis_plan'),
    ('2023', '3.2', 'Water quality', 'data_protocols'),
    ('2023', '3.3', 'Asking permission', 'staff_verification'),
    ('2023', '3.4', 'What the data says', 'evidence_synthesis')
  ) AS o (module, code, title, milestone)
ON CONFLICT (module_id, code) DO NOTHING;

UPDATE outcomes o SET description = r.description, rubric = r.rubric::jsonb
  FROM (VALUES
    ('In the field', 'Random quadrats',
     'Place quadrats without bias, and explain how each point was picked',
     '{"rows": [
       {"criterion": "Method can be repeated", "notYet": "Points are placed “at random” with no method",
        "meets": "Names the method and the range used", "further": "Shows the numbers drawn"},
       {"criterion": "Bias is avoided", "notYet": "Easy or dry spots are chosen",
        "meets": "Points are fixed before the trip", "further": "Explains what happens when a point fails"},
       {"criterion": "Evidence is attached", "notYet": "No photo or data",
        "meets": "One photo or data sheet", "further": "Photo, data sheet and field note"}]}'),
    ('Maps and data sheets', 'Plot map', 'Produce a plot map another team could follow',
     '{"rows": [
       {"criterion": "Scale bar and north arrow", "notYet": "One of them is missing",
        "meets": "Both are there", "further": ""},
       {"criterion": "Every plot labelled", "notYet": "Some plots have no label",
        "meets": "Each plot has the label used in the data sheet", "further": ""}]}')
  ) AS r (module, title, description, rubric)
  JOIN modules m ON m.title = r.module
  JOIN course_versions v ON v.id = m.course_version_id AND v.version_no = 1
 WHERE o.module_id = m.id AND o.title = r.title AND o.rubric = '{}';

INSERT INTO cohorts (id, name, starts_on) VALUES
  ('019b0000-0000-7000-8000-000000000c01', 'Demo cohort', '2027-01-11')
ON CONFLICT (id) DO NOTHING;

-- Three starter tracks for staff (SRS OI-08). The course leads replace the words with their own.
INSERT INTO learning_tracks (id) VALUES
  ('019b0000-0000-7000-8000-0000000b0001'),
  ('019b0000-0000-7000-8000-0000000b0002'),
  ('019b0000-0000-7000-8000-0000000b0003')
ON CONFLICT (id) DO NOTHING;
INSERT INTO learning_versions (id, track_id, version_no, status, published_at, mandatory, content)
VALUES
  ('019b0000-0000-7000-8000-0000000c0001', '019b0000-0000-7000-8000-0000000b0001', 1, 'published', now(), true, '{
 "title": "Protecting student data",
 "summary": "What we keep, who may open it, and what to do when something goes wrong.",
 "skills": [
  "data protection"
 ],
 "mandatory": true,
 "lessons": [
  {
   "id": "019b0000-0000-7000-8000-0000000a0001",
   "title": "What counts as personal",
   "minutes": 4,
   "body": "Anything that points to one person is personal: a name, an email address, a photo with a face, a place where somebody lives.\n\nA student''s writing and feedback are personal too, because they say how that student is doing.\n\n- **Keep it in the studio.** Do not copy names or work into your own files or chats.\n- **Say less.** In a message about a problem, name the piece of work and not the person.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0002",
     "question": "Which of these is personal?",
     "options": [
      "The number of plots in a transect",
      "A photo of a farmer beside a plot",
      "The title of a course"
     ],
     "correct": 1,
     "explanation": "A face points to one person, so the farmer has a say in it, just like a student has."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0003",
   "title": "Who may open a workbook",
   "minutes": 3,
   "body": "You can open the work of students in your own cohorts, and single pieces that somebody assigned to you. Administrators can open everything.\n\nThe studio enforces this. If you see *We could not find that*, it is usually not a fault: the work belongs to another cohort.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0004",
     "question": "A colleague from another cohort asks to see a workbook. What do you do?",
     "options": [
      "Send them a screenshot",
      "Ask the course lead to assign the section to them",
      "Lend them your account"
     ],
     "correct": 1,
     "explanation": "An assignment gives them exactly that section, and the audit log shows it. Nobody should ever use your account."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0005",
   "title": "Photos and locations",
   "minutes": 4,
   "body": "Photos can carry the place where they were taken. The studio removes it when a photo is uploaded, unless the student chooses to keep it.\n\nLook at the picture itself as well. A house, a school sign or a number plate can give a place away.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0006",
     "question": "A photo shows a school sign behind the plot. What helps most?",
     "options": [
      "Ask the student for a photo without the sign",
      "Verify it, the location is removed anyway",
      "Delete the student''s evidence"
     ],
     "correct": 0,
     "explanation": "The studio removes the hidden location, but it cannot see what is in the picture. You can."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0007",
   "title": "When a file goes astray",
   "minutes": 3,
   "body": "You sent a data sheet to the wrong person. It happens. What matters is the next ten minutes: tell the data lead, say which file it was, and do not try to fix it quietly.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0008",
     "question": "A student''s consent form went to the whole cohort. What comes first?",
     "options": [
      "Ask everyone to delete it",
      "Tell the data lead now",
      "Wait to see if anyone notices"
     ],
     "correct": 1,
     "explanation": "The data lead can recall the file and knows who must be told. Asking people to delete it comes next."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0009",
   "title": "Asking for an export",
   "minutes": 3,
   "body": "A student may ask what the studio holds about them, or ask to be erased. An administrator does both, from **People**.\n\nPass the request on the same day. Do not collect the files yourself, because you would miss some of them.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0010",
     "question": "A student writes: “Please delete everything about me.” What do you do?",
     "options": [
      "Remove their evidence one by one",
      "Explain that this is not possible",
      "Tell an administrator today"
     ],
     "correct": 2,
     "explanation": "Only an administrator can erase somebody, and only then is nothing forgotten."
    }
   ]
  }
 ]
}'),
  ('019b0000-0000-7000-8000-0000000c0002', '019b0000-0000-7000-8000-0000000b0002', 1, 'published', now(), false, '{
 "title": "Giving feedback that helps",
 "summary": "One clear next step, in words a tired student can use.",
 "skills": [
  "giving feedback"
 ],
 "mandatory": false,
 "lessons": [
  {
   "id": "019b0000-0000-7000-8000-0000000a0011",
   "title": "Start with what works",
   "minutes": 3,
   "body": "Name one thing that is good, and say why. “Good job” teaches nothing. “The scale bar makes this easy to check” tells the student what to do again.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0012",
     "question": "Which one helps most?",
     "options": [
      "Well done!",
      "Nice map, 8 out of 10",
      "The labels match the data sheet, so I could follow every plot"
     ],
     "correct": 2,
     "explanation": "It says what is good, and why it matters."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0013",
   "title": "One next step",
   "minutes": 4,
   "body": "A tired student can do one thing tonight, not nine. Choose the change that matters most, and leave the rest for later.\n\nWrite it as something to do: “Add the date to each row”, and not “The table is incomplete”.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0014",
     "question": "A data sheet has five problems. What do you write?",
     "options": [
      "All five, so that nothing is missed",
      "The one that blocks the analysis, as something to do",
      "Nothing, and verify it"
     ],
     "correct": 1,
     "explanation": "The other four can wait for the next round, and some will be solved on the way."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0015",
   "title": "Point to the place",
   "minutes": 2,
   "body": "Choose the words in the workbook that you mean, and comment there. The student sees your comment beside those words and does not have to search.",
   "files": [],
   "questions": []
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0016",
   "title": "When it is not there yet",
   "minutes": 4,
   "body": "Asking for a change is not a punishment. Say what is missing, what it is for, and that you look forward to the next version.\n\nLeave out *just*, *simply* and *obviously*. They make a hard thing sound easy.",
   "files": [],
   "questions": []
  }
 ]
}'),
  ('019b0000-0000-7000-8000-0000000c0003', '019b0000-0000-7000-8000-0000000b0003', 1, 'published', now(), false, '{
 "title": "Using the review queue",
 "summary": "Shortcuts, assigning work, and staying inside the time.",
 "skills": [
  "using the review queue"
 ],
 "mandatory": false,
 "lessons": [
  {
   "id": "019b0000-0000-7000-8000-0000000a0017",
   "title": "Reading the queue",
   "minutes": 3,
   "body": "Work waits oldest first. The time on the right is how long is left for a first answer. Orange means that it is almost over.\n\n**Mine** shows what is assigned to you. **All** shows everything you may review.",
   "files": [],
   "questions": [
    {
     "id": "019b0000-0000-7000-8000-0000000a0018",
     "question": "What stops the clock?",
     "options": [
      "Opening the work",
      "Your first answer, such as feedback",
      "Assigning it to somebody"
     ],
     "correct": 1,
     "explanation": "A decision or feedback counts. Looking at it does not help the student yet."
    }
   ]
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0019",
   "title": "Deciding quickly and well",
   "minutes": 4,
   "body": "On a computer, press **J** and **K** to move through the list, **V** to verify, **R** to ask for a change, and **F** for feedback alone.\n\nThe rubric shows what to look for. The ticks are for you, and nobody else sees them.",
   "files": [],
   "questions": []
  },
  {
   "id": "019b0000-0000-7000-8000-0000000a0020",
   "title": "Try it on made-up work",
   "minutes": 10,
   "body": "Open the practice queue from the Learning Space. It works like the real one, and nothing you do there reaches a student. Get something wrong on purpose, and see what happens.",
   "files": [],
   "questions": []
  }
 ]
}')
ON CONFLICT (track_id, version_no) DO NOTHING;
