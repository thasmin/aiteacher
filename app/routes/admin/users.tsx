import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn, json } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { getSession } from "../../lib/auth";
import { loadSession } from "../../lib/authClient";
import db from "../../lib/db/db";
import { updateUserRole } from "../../lib/serverFns";

const BoxIcon: React.FC<{ name: string }> = ({ name }) => {
	// @ts-ignore
	return <box-icon name={name} />;
};

export const loadAllUsers = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getSession();
		if (!user || user.role !== "admin")
			throw json({ message: "Unauthorized" }, { status: 403 });
		return db
			.selectFrom("users")
			.select(["id", "name", "email", "role"])
			.orderBy("name")
			.execute();
	},
);

export const Route = createFileRoute("/admin/users")({
	component: AdminUsersPage,
});

interface User {
	id: string;
	name: string;
	email: string;
	role: "student" | "admin";
}

function AdminUsersPage() {
	const navigate = useNavigate();
	const [editingUserId, setEditingUserId] = useState("");
	const [selectedRole, setSelectedRole] = useState<"student" | "admin">(
		"student",
	);

	const { data: userData } = useQuery({
		queryKey: ["user"],
		queryFn: loadSession,
	});

	const { data: users, refetch } = useQuery({
		queryKey: ["admin", "users"],
		queryFn: loadAllUsers,
	});

	const updateRoleMutation = useMutation({
		mutationFn: (data: { userId: string; role: "student" | "admin" }) =>
			updateUserRole({ data }),
		onSuccess: () => {
			setEditingUserId("");
			refetch();
		},
	});

	useEffect(() => {
		if (userData && userData.role !== "admin") {
			navigate({ to: "/" });
		}
	}, [userData, navigate]);

	const handleEditRole = (user: User) => {
		setEditingUserId(user.id);
		setSelectedRole(user.role);
	};

	const handleSubmitRole = (userId: string) => {
		const formData = new FormData();
		formData.append("userId", userId.toString());
		formData.append("role", selectedRole);
		updateRoleMutation.mutate({ userId, role: selectedRole });
	};

	if (!userData) {
		return (
			<Layout>
				<h1 className="text-2xl font-bold mb-6">Loading...</h1>
			</Layout>
		);
	}

	if (userData.role !== "admin") {
		return null; // Will redirect due to useEffect
	}

	return (
		<Layout>
			<h1 className="text-2xl font-bold mb-6">User Management</h1>
			<div className="bg-white rounded-lg shadow-sm p-6">
				<table className="w-full">
					<thead>
						<tr className="border-b">
							<th className="text-left p-2">Name</th>
							<th className="text-left p-2">Email</th>
							<th className="text-left p-2">Role</th>
							<th className="text-left p-2">Actions</th>
						</tr>
					</thead>
					<tbody>
						{users?.map((user: User) => (
							<tr key={user.id} className="border-b">
								<td className="p-2">{user.name}</td>
								<td className="p-2">{user.email}</td>
								<td className="p-2">
									{editingUserId === user.id ? (
										<div className="flex gap-2">
											<select
												value={selectedRole}
												onChange={(e) =>
													setSelectedRole(e.target.value as "student" | "admin")
												}
												className="border rounded p-1"
											>
												<option value="user">user</option>
												<option value="admin">admin</option>
											</select>
											<button
												type="button"
												className="leading-0 border rounded p-1"
												onClick={() => handleSubmitRole(user.id)}
											>
												<BoxIcon name="check" />
											</button>
											<button
												type="button"
												className="leading-0 border rounded p-1"
												onClick={() => setEditingUserId("")}
											>
												<BoxIcon name="x" />
											</button>
										</div>
									) : (
										<div className="flex items-center gap-2">
											<div>{user.role}</div>
											<button
												type="button"
												className="leading-0 border rounded p-1"
												onClick={() => setEditingUserId(user.id)}
											>
												<BoxIcon name="edit" />
											</button>
										</div>
									)}
								</td>
								<td className="p-2">
									<Link
										to="/admin/users/$userId/progress"
										params={{ userId: user.id }}
										onClick={() => handleEditRole(user)}
										className="border px-3 py-1 rounded text-sm"
									>
										Progress
									</Link>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</Layout>
	);
}
