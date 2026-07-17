'use client';

import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { motion, AnimatePresence } from 'framer-motion';
import { Users, UserPlus, Trash2, Shield, Crown, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { useToast } from '@/hooks/use-toast';

type Member = {
  id: string;
  user_id: string;
  role: string;
  joined_at: string;
  profile: {
    full_name: string | null;
    avatar_url: string | null;
  };
  email?: string;
};

export default function TeamPage() {
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const isAdmin = activeMember?.role === 'admin';

  const [members, setMembers] = React.useState<Member[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState('member');
  const [inviting, setInviting] = React.useState(false);
  const [removeMember, setRemoveMember] = React.useState<Member | null>(null);
  const [removeLoading, setRemoveLoading] = React.useState(false);

  const loadMembers = React.useCallback(async () => {
    if (!activeTenant) return;
    const { data } = await supabase
      .from('tenant_members')
      .select('*, profile:profiles!tenant_members_user_id_fkey(full_name, avatar_url)')
      .eq('tenant_id', activeTenant.id)
      .order('joined_at', { ascending: true });
    setMembers((data || []) as Member[]);
    setLoading(false);
  }, [activeTenant, supabase]);

  React.useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleInvite = async () => {
    if (!activeTenant || !activeMember) return;
    setInviting(true);

    // Look up user by email
    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', inviteEmail)
      .maybeSingle();

    // Try to find by email in auth — we can't query auth.users directly,
    // so we use the profiles table approach. In a real app, this would be
    // an invite email flow. For demo, we look up by user ID or email.
    const { data: existingMember } = await supabase
      .from('tenant_members')
      .select('id')
      .eq('tenant_id', activeTenant.id)
      .eq('user_id', inviteEmail)
      .maybeSingle();

    if (existingMember) {
      toast({ title: 'Already a member', description: 'This user is already in your organization.', variant: 'destructive' });
      setInviting(false);
      return;
    }

    const { error } = await supabase.from('tenant_members').insert({
      tenant_id: activeTenant.id,
      user_id: inviteEmail,
      role: inviteRole,
    });

    if (error) {
      toast({
        title: 'Invite failed',
        description: error.message + ' — Make sure the user has registered with this email/ID.',
        variant: 'destructive',
      });
    } else {
      await supabase.from('activity_logs').insert({
        tenant_id: activeTenant.id,
        user_id: activeMember.user_id,
        action: 'member.invited',
        entity_type: 'tenant_member',
        entity_id: inviteEmail,
        metadata: { role: inviteRole },
      });
      toast({ title: 'Member added', description: 'The user has been added to your organization.' });
      setInviteEmail('');
      setInviteOpen(false);
      loadMembers();
    }
    setInviting(false);
  };

  const handleRoleChange = async (member: Member, newRole: string) => {
    if (!activeTenant) return;
    const { error } = await supabase
      .from('tenant_members')
      .update({ role: newRole })
      .eq('id', member.id);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Role updated' });
      loadMembers();
    }
  };

  const handleRemove = async () => {
    if (!removeMember) return;
    setRemoveLoading(true);
    const { error } = await supabase.from('tenant_members').delete().eq('id', removeMember.id);
    if (error) {
      toast({ title: 'Remove failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Member removed' });
      loadMembers();
    }
    setRemoveLoading(false);
    setRemoveMember(null);
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Team</h1>
          <p className="text-sm text-muted-foreground">
            Manage members and their roles in {activeTenant?.name}.
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => setInviteOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" />
            Add Member
          </Button>
        )}
      </div>

      <div className="grid gap-3">
        <AnimatePresence mode="popLayout">
          {members.map((member, i) => (
            <motion.div
              key={member.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ delay: i * 0.03 }}
            >
              <Card>
                <CardContent className="flex items-center gap-4 p-4">
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={member.profile?.avatar_url || undefined} />
                    <AvatarFallback>
                      {member.profile?.full_name?.[0]?.toUpperCase() || '?'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1">
                    <p className="font-medium">{member.profile?.full_name || 'Unknown'}</p>
                    <p className="text-xs text-muted-foreground">
                      Joined {new Date(member.joined_at).toLocaleDateString()}
                    </p>
                  </div>
                  {member.role === 'admin' ? (
                    <Badge className="gap-1.5 bg-primary/15 text-primary border-primary/30" variant="outline">
                      <Crown className="h-3 w-3" />
                      Admin
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1.5">
                      <Shield className="h-3 w-3" />
                      Member
                    </Badge>
                  )}
                  {isAdmin && member.user_id !== activeMember?.user_id && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm">
                          Manage
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleRoleChange(member, member.role === 'admin' ? 'member' : 'admin')}>
                          {member.role === 'admin' ? 'Demote to Member' : 'Promote to Admin'}
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-destructive" onClick={() => setRemoveMember(member)}>
                          Remove from team
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
  <DialogContent className="max-w-md">
    <DialogHeader>
      <DialogTitle>Add team member</DialogTitle>
      <DialogDescription>
        Enter the user ID of a registered Orvix user to add them to this organization.
      </DialogDescription>
    </DialogHeader>

    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="inviteEmail">User ID</Label>
        <Input
          id="inviteEmail"
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
          placeholder="Paste user UUID here"
        />
      </div>

      <div className="space-y-2">
        <Label>Role</Label>
        <Select value={inviteRole} onValueChange={setInviteRole}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="member">Member</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={() => setInviteOpen(false)}>
          Cancel
        </Button>

        <Button
          onClick={handleInvite}
          disabled={inviting || !inviteEmail.trim()}
        >
          {inviting ? "Adding..." : "Add member"}
        </Button>
      </div>
    </div>
  </DialogContent>
</Dialog>
      <ConfirmDialog
        open={!!removeMember}
        onClose={() => setRemoveMember(null)}
        onConfirm={handleRemove}
        title="Remove member?"
        description={`Remove ${removeMember?.profile?.full_name || 'this user'} from your organization? They will lose access to all projects.`}
        confirmLabel="Remove"
        loading={removeLoading}
        destructive
      />
    </div>
  );
}
