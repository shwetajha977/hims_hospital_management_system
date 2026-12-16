-- Generated from app/models.py (PostgreSQL). Tables are also auto-created on API startup.

CREATE TABLE beds (
	id SERIAL NOT NULL, 
	ward_name VARCHAR(80) NOT NULL, 
	bed_number VARCHAR(20) NOT NULL, 
	bed_type VARCHAR(30) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	daily_rate FLOAT NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_ward_bed UNIQUE (ward_name, bed_number)
);

CREATE INDEX ix_beds_ward_name ON beds (ward_name);

CREATE INDEX ix_beds_status ON beds (status);

CREATE TABLE patients (
	id SERIAL NOT NULL, 
	uhid VARCHAR(30) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	dob DATE, 
	age INTEGER, 
	gender VARCHAR(10) NOT NULL, 
	phone VARCHAR(20) NOT NULL, 
	address VARCHAR(300) NOT NULL, 
	emergency_name VARCHAR(120) NOT NULL, 
	emergency_phone VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_patients_name ON patients (name);

CREATE UNIQUE INDEX ix_patients_uhid ON patients (uhid);

CREATE INDEX ix_patients_phone ON patients (phone);

CREATE TABLE rates (
	id SERIAL NOT NULL, 
	category VARCHAR(30) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	price FLOAT NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	email VARCHAR(160) NOT NULL, 
	password_hash VARCHAR(100) NOT NULL, 
	role VARCHAR(20) NOT NULL, 
	active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE TABLE audit_logs (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	user_name VARCHAR(120), 
	action VARCHAR(60) NOT NULL, 
	detail VARCHAR(500) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_audit_logs_action ON audit_logs (action);

CREATE TABLE doctors (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	department VARCHAR(80) NOT NULL, 
	speciality VARCHAR(120) NOT NULL, 
	available_days VARCHAR(40) NOT NULL, 
	start_time VARCHAR(5) NOT NULL, 
	end_time VARCHAR(5) NOT NULL, 
	consultation_fee FLOAT NOT NULL, 
	active BOOLEAN NOT NULL, 
	user_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_doctors_department ON doctors (department);

CREATE TABLE admissions (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	doctor_id INTEGER NOT NULL, 
	bed_id INTEGER, 
	department VARCHAR(80) NOT NULL, 
	reason VARCHAR(300) NOT NULL, 
	admission_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id), 
	FOREIGN KEY(doctor_id) REFERENCES doctors (id), 
	FOREIGN KEY(bed_id) REFERENCES beds (id)
);

CREATE UNIQUE INDEX uq_active_patient ON admissions (patient_id) WHERE status = 'Admitted';

CREATE UNIQUE INDEX uq_active_bed ON admissions (bed_id) WHERE status = 'Admitted';

CREATE INDEX ix_admissions_status ON admissions (status);

CREATE INDEX ix_admissions_patient_id ON admissions (patient_id);

CREATE TABLE appointments (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	doctor_id INTEGER NOT NULL, 
	department VARCHAR(80) NOT NULL, 
	date DATE NOT NULL, 
	slot VARCHAR(5) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	reason VARCHAR(300), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id), 
	FOREIGN KEY(doctor_id) REFERENCES doctors (id)
);

CREATE INDEX ix_appointments_patient_id ON appointments (patient_id);

CREATE INDEX ix_appointments_date ON appointments (date);

CREATE UNIQUE INDEX uq_active_slot ON appointments (doctor_id, date, slot) WHERE status <> 'Cancelled';

CREATE INDEX ix_appointments_doctor_id ON appointments (doctor_id);

CREATE INDEX ix_appointments_status ON appointments (status);

CREATE TABLE bills (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	admission_id INTEGER, 
	discount FLOAT NOT NULL, 
	tax_percent FLOAT NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id), 
	UNIQUE (admission_id), 
	FOREIGN KEY(admission_id) REFERENCES admissions (id)
);

CREATE INDEX ix_bills_patient_id ON bills (patient_id);

CREATE TABLE consultations (
	id SERIAL NOT NULL, 
	appointment_id INTEGER NOT NULL, 
	patient_id INTEGER NOT NULL, 
	doctor_id INTEGER NOT NULL, 
	symptoms TEXT, 
	diagnosis TEXT NOT NULL, 
	notes TEXT, 
	advice TEXT, 
	prescription TEXT NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (appointment_id), 
	FOREIGN KEY(appointment_id) REFERENCES appointments (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id), 
	FOREIGN KEY(doctor_id) REFERENCES doctors (id)
);

CREATE INDEX ix_consultations_patient_id ON consultations (patient_id);

CREATE TABLE discharges (
	id SERIAL NOT NULL, 
	admission_id INTEGER NOT NULL, 
	discharge_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	diagnosis TEXT NOT NULL, 
	summary TEXT NOT NULL, 
	advice TEXT, 
	follow_up VARCHAR(300), 
	final_status VARCHAR(30) NOT NULL, 
	override_reason VARCHAR(300), 
	override_balance FLOAT, 
	discharged_by INTEGER, 
	PRIMARY KEY (id), 
	UNIQUE (admission_id), 
	FOREIGN KEY(admission_id) REFERENCES admissions (id), 
	FOREIGN KEY(discharged_by) REFERENCES users (id)
);

CREATE TABLE bill_items (
	id SERIAL NOT NULL, 
	bill_id INTEGER NOT NULL, 
	category VARCHAR(30) NOT NULL, 
	description VARCHAR(200) NOT NULL, 
	quantity FLOAT NOT NULL, 
	unit_price FLOAT NOT NULL, 
	auto_key VARCHAR(20), 
	PRIMARY KEY (id), 
	FOREIGN KEY(bill_id) REFERENCES bills (id)
);

CREATE INDEX ix_bill_items_bill_id ON bill_items (bill_id);

CREATE TABLE payments (
	id SERIAL NOT NULL, 
	bill_id INTEGER NOT NULL, 
	amount FLOAT NOT NULL, 
	mode VARCHAR(20) NOT NULL, 
	reference VARCHAR(80), 
	paid_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	received_by INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(bill_id) REFERENCES bills (id), 
	FOREIGN KEY(received_by) REFERENCES users (id)
);

CREATE INDEX ix_payments_bill_id ON payments (bill_id);
