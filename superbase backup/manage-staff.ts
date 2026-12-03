

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";

const SITE_URL =
  "https://shoke420.github.io/Dooba-Tasty-Blends/set-password.html";

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    try {
      const userId = ctx.userClaims?.id;

      if (!userId) {
        return Response.json(
          { error: "Please sign in first." },
          { status: 401 }
        );
      }

      const body = await req.json();
      const action = body.action;

      // ACTION 1: Staff or Manager completes account setup.
      if (action === "complete-setup") {
        const fullName = String(body.full_name || "").trim();

        if (!fullName || fullName.length > 100) {
          return Response.json(
            { error: "Enter a valid full name (maximum 100 characters)." },
            { status: 400 }
          );
        }

        const { data: profile, error: profileError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("role")
            .eq("id", userId)
            .maybeSingle();

        if (profileError) throw profileError;

        if (!profile || !["staff", "manager"].includes(profile.role)) {
          return Response.json(
            { error: "This action is only available to Staff and Managers." },
            { status: 403 }
          );
        }

        const { error: updateError } = await ctx.supabaseAdmin
          .from("profiles")
          .update({ full_name: fullName })
          .eq("id", userId);

        if (updateError) throw updateError;

        return Response.json({
          success: true,
          message: "Account setup completed successfully."
        });
      }

      // All remaining actions are Owner-only.
      const { data: owner, error: ownerError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("role")
          .eq("id", userId)
          .maybeSingle();

      if (ownerError) throw ownerError;

      if (owner?.role !== "owner") {
        return Response.json(
          { error: "Only the owner can manage team accounts." },
          { status: 403 }
        );
      }

      // Helper: retrieve all Auth users, including accounts beyond page 1.
      const getAllAuthUsers = async () => {
        const allUsers = [];
        let page = 1;
        const perPage = 1000;

        while (true) {
          const { data, error } =
            await ctx.supabaseAdmin.auth.admin.listUsers({
              page,
              perPage
            });

          if (error) throw error;

          allUsers.push(...data.users);

          if (data.users.length < perPage) break;

          page++;
        }

        return allUsers;
      };

      // ACTION 2: List Staff and Managers.
      if (action === "list") {
        const { data: profiles, error: profilesError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id, full_name, role")
            .in("role", ["staff", "manager"])
            .order("full_name");

        if (profilesError) throw profilesError;

        const users = await getAllAuthUsers();

        const team = (profiles || []).map(profile => {
          const authUser = users.find(
            user => user.id === profile.id
          );

          return {
            id: profile.id,
            full_name: profile.full_name,
            role: profile.role,
            email: authUser?.email || "Email unavailable"
          };
        });

        return Response.json({
          success: true,
          team
        });
      }

      const email = String(body.email || "").trim().toLowerCase();

      // ACTION 3: Generate a password recovery link.
      if (action === "password-link") {
        if (!email || !email.includes("@")) {
          return Response.json(
            { error: "Enter a valid email address." },
            { status: 400 }
          );
        }

        const users = await getAllAuthUsers();

        const existingUser = users.find(
          user => user.email?.toLowerCase() === email
        );

        if (!existingUser || existingUser.id === userId) {
          return Response.json(
            { error: "Team account not found." },
            { status: 404 }
          );
        }

        const { data: profile, error: checkError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("role")
            .eq("id", existingUser.id)
            .maybeSingle();

        if (checkError) throw checkError;

        if (!profile || !["staff", "manager"].includes(profile.role)) {
          return Response.json(
            { error: "This is not a Staff or Manager account." },
            { status: 403 }
          );
        }

        const { data, error } =
          await ctx.supabaseAdmin.auth.admin.generateLink({
            type: "recovery",
            email,
            options: { redirectTo: SITE_URL }
          });

        if (error) throw error;

        return Response.json({
          success: true,
          message: "Password recovery link created.",
          recoveryLink: data.properties.action_link
        });
      }

      // ACTION 4: Invite a new Staff member or Manager.
      if (action === "invite") {
        const name = String(body.name || "").trim();
        const role = String(body.role || "staff").toLowerCase();

        if (!name || name.length > 100 || !email || !email.includes("@")) {
          return Response.json(
            { error: "Enter a valid name and email address." },
            { status: 400 }
          );
        }

        if (!["staff", "manager"].includes(role)) {
          return Response.json(
            { error: "You can only invite Staff or Managers." },
            { status: 400 }
          );
        }

        const users = await getAllAuthUsers();

        const alreadyExists = users.some(
          user => user.email?.toLowerCase() === email
        );

        if (alreadyExists) {
          return Response.json(
            { error: "This email already has an authentication account. Use password recovery or check the existing team list." },
            { status: 409 }
          );
        }

        const { data, error } =
          await ctx.supabaseAdmin.auth.admin.generateLink({
            type: "invite",
            email,
            options: {
              data: { full_name: name },
              redirectTo: SITE_URL
            }
          });

        if (error) throw error;

        const newUserId = data.user.id;

        const { data: existingProfile, error: checkError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("role")
            .eq("id", newUserId)
            .maybeSingle();

        if (checkError) throw checkError;

        if (existingProfile?.role === "owner") {
          await ctx.supabaseAdmin.auth.admin.deleteUser(newUserId);

          return Response.json(
            { error: "An Owner account cannot be replaced." },
            { status: 409 }
          );
        }

        const { error: profileError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .upsert(
              {
                id: newUserId,
                full_name: name,
                role
              },
              { onConflict: "id" }
            );

        if (profileError) {
          await ctx.supabaseAdmin.auth.admin.deleteUser(newUserId);
          throw profileError;
        }

        return Response.json({
          success: true,
          message: `${role === "manager" ? "Manager" : "Staff"} invitation created.`,
          invitationLink: data.properties.action_link
        });
      }

      // ACTION 5: Change a Staff or Manager role.
      if (action === "update-role") {
        const targetUserId = String(body.target_user_id || "");
        const newRole = String(body.role || "").toLowerCase();

        if (!targetUserId || targetUserId === userId) {
          return Response.json(
            { error: "Invalid team member." },
            { status: 400 }
          );
        }

        if (!["staff", "manager"].includes(newRole)) {
          return Response.json(
            { error: "Only Staff and Manager roles can be assigned." },
            { status: 400 }
          );
        }

        const { data: target, error: targetError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id, full_name, role")
            .eq("id", targetUserId)
            .maybeSingle();

        if (targetError) throw targetError;

        if (!target || !["staff", "manager"].includes(target.role)) {
          return Response.json(
            { error: "Team member not found or role cannot be changed." },
            { status: 404 }
          );
        }

        const { error: updateError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .update({ role: newRole })
            .eq("id", targetUserId);

        if (updateError) throw updateError;

        return Response.json({
          success: true,
          message: `${target.full_name || "Team member"} is now ${newRole}.`
        });
      }

      // ACTION 6: Remove a Staff or Manager account.
      if (action === "remove") {
        const targetUserId = String(body.target_user_id || "");

        if (!targetUserId || targetUserId === userId) {
          return Response.json(
            { error: "Invalid team member." },
            { status: 400 }
          );
        }

        const { data: target, error: targetError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id, full_name, role")
            .eq("id", targetUserId)
            .maybeSingle();

        if (targetError) throw targetError;

        if (!target || !["staff", "manager"].includes(target.role)) {
          return Response.json(
            { error: "This account cannot be removed." },
            { status: 403 }
          );
        }

        // Remove the profile first. If deleting the Auth account fails,
        // restore the profile so the team member is not left half-removed.
        const { error: profileDeleteError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .delete()
            .eq("id", targetUserId);

        if (profileDeleteError) throw profileDeleteError;

        const { error: authDeleteError } =
          await ctx.supabaseAdmin.auth.admin.deleteUser(targetUserId);

        if (authDeleteError) {
          const { error: restoreError } =
            await ctx.supabaseAdmin
              .from("profiles")
              .upsert({
                id: target.id,
                full_name: target.full_name,
                role: target.role
              });

          if (restoreError) {
            throw new Error(
              "Account removal failed and profile restoration also failed. Please check the team account in Supabase."
            );
          }

          throw authDeleteError;
        }

        return Response.json({
          success: true,
          message: `${target.full_name || "Team member"} has been removed.`
        });
      }

      return Response.json(
        { error: "Unsupported action." },
        { status: 400 }
      );

    } catch (error) {
      console.error("Staff management error:", error);

      return Response.json(
        {
          error: error instanceof Error
            ? error.message
            : "Could not complete the request."
        },
        { status: 500 }
      );
    }
  })
};
